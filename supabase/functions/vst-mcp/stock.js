// Công cụ MCP `ho_so_ma`: mọi thẻ của Tổng quan một mã (trang Tổng quan, Đồ thị kỹ thuật) gọi bằng tham số muc. Nạp sau web.js; phép tính là các file js/ của web.
// Thêm một thẻ mới ở trang Tổng quan mã thì thêm một mục vào MUC và một dòng ở BANG_DOI_CHIEU.md. Kiểm thử: node tests/mcp-stock.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, rnd = K.rnd, bad = K.bad, ty = K.ty, str = K.str, slim = K.slim, MIN = K.MIN, HOUR = K.HOUR;
  const pct = function (v, d) { return v == null || !isFinite(v) ? null : rnd(v * 100, d == null ? 1 : d); }, dong = function (v) { return v == null ? null : rnd(v * 1000, 0); };
  const info = function (s) { return (VST.universe.info[s]) || {}; }, SAN = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };
  const hm = function (sec) { return new Date((sec + 7 * 3600) * 1000).toISOString().slice(11, 19); };

  // ---------- Lãnh đạo, cổ đông ----------
  const KIND = { in: 'người nội bộ', rel: 'người liên quan của người nội bộ', big: 'cổ đông lớn', co: 'chính công ty', fund: 'quỹ' }, PHASE = { wait: 'chưa tới ngày giao dịch', on: 'đang trong thời gian đăng ký', end: 'đã hết thời gian đăng ký' }, SIDE = { buy: 'mua', sell: 'bán', both: 'mua và bán' };
  function deal(o, day) {
    return { ma: o.s, ngay_cong_bo: o.d, loai: o.k === 'reg' ? 'đăng ký giao dịch' : o.k === 'own' ? 'thay đổi sở hữu' : 'kết quả giao dịch', nguoi: o.who || null, la: KIND[o.kind] || undefined, chuc_vu: o.role || undefined, quan_he: o.rel || undefined, lien_quan_toi: o.via ? o.via + (o.viaRole ? ' (' + o.viaRole + ')' : '') : undefined,
      chieu: SIDE[o.side] || null, dang_ky_cp: o.reg, da_giao_dich_cp: o.did, mua_cp: o.nb, ban_cp: o.ns, truoc_cp: o.a, truoc_pct: o.ap, sau_cp: o.b, sau_pct: o.bp, tu_ngay: o.f, den_ngay: o.z, cach_giao_dich: o.how, muc_dich: o.why, tinh_trang: PHASE[VST.insider.phase(o, day)] || undefined,
      canh_bao: o.odd ? 'số trước cộng trừ số đã giao dịch không khớp số sau, xem công bố gốc' : undefined, thieu: o.need ? (o.x === 'HOSE' ? 'chưa có số: HOSE để số trong tệp quét ảnh, bảng của Vietcap (chậm khoảng một phiên) chưa có công bố này' : 'công bố không ghi số trong phần chữ') : undefined, so_lay_tu: o.src === 'iq' ? 'bảng giao dịch nội bộ của Vietcap' : undefined, tieu_de: o.title, cong_bo_goc: o.url || undefined };
  }
  const scanned = function (l) { const n = l.filter(function (o) { return o.need; }).length; return n ? n + ' công bố chưa có số lượng (HOSE để số trong tệp quét ảnh, bảng của Vietcap thường có sau khoảng một phiên), xem ở cong_bo_goc' : null; };
  // Điền số của HOSE từ bảng giao dịch nội bộ Vietcap như thẻ trên web (js/insider.js fill). Tối đa max mã mới nhất, nguồn lỗi thì để thiếu.
  const iqKept = new Map(); // không dùng K.memo vì mỗi lượt có thể tới 60 mã, đẩy hết kết quả khác ra khỏi bộ nhớ
  async function numbers(list, max) {
    const by = {}, all = VST.insider.lacking(list), l = all.slice(0, max); if (!l.length) return list;
    await K.pool(l, 8, async function (s) { try { const c = iqKept.get(s); if (c && Date.now() - c.at < 2 * HOUR) { by[s] = c.r; return; } const j = await K.json(K.IQ + 'company/' + s + '/insider-transaction?page=0&size=60', K.IQ_UA, 12000), r = j && j.data && j.data.content; if (!Array.isArray(r)) throw new Error('lạ'); by[s] = r; iqKept.set(s, { at: Date.now(), r: r }); } catch (e) { console.log('iqdeal', s, String(e.message).slice(0, 60)); } });
    return VST.insider.fill(list, by);
  }
  async function insiders(s, a, now, miss) {
    const I = VST.insider, l = await numbers(await I.symbol(s), 1), n = K.count(a.so_dong, 15, 60), day = K.vnNow(now).date, z = I.sum(l, K.addDays(day, -90)), t = l.slice(0, n), w = scanned(t); if (w) miss.push('Lãnh đạo, cổ đông mua bán: ' + w);
    return { trong_90_ngay: { so_cong_bo: z.n, dang_ky_mua_cp: z.regBuy, dang_ky_ban_cp: z.regSell, da_mua_cp: z.buy, da_ban_cp: z.sell, cong_bo_thieu_so: z.need }, tong_so_cong_bo_doc_duoc: l.length, danh_sach: t.map(function (o) { return deal(o, day); }) };
  }
  async function owners(s, a, now) {
    const I = VST.insider, day = K.vnNow(now).date, g = await Promise.all([I.holders(s), I.symbol(s).then(function (l) { return numbers(l, 1); }).catch(function () { return []; }), I.splits(s).catch(function () { return []; })]), l = I.mergeHolders(g[0], g[1], g[2], day); if (!l.length) return null;
    return { so_nguoi: l.length, danh_sach: l.slice(0, K.count(a.so_dong, 20, 60)).map(function (h) { return { ten: h.n, vai_tro: h.r || undefined, so_cp: h.q, ty_le_pct: rnd(h.p), ty_le_ca_nhom_pct: h.g == null ? undefined : rnd(h.g), so_tai_ngay: h.d, to_chuc: !!h.org, uoc_tinh: h.est ? 'đã nhân theo các lần chia cổ phiếu sau ngày đó' : undefined, lay_tu_cong_bo: h.src ? true : undefined }; }),
      cach_doc: 'Nguồn không xóa ngay cổ đông đã bán hết, và ngày ghi số của từng người khác nhau (so_tai_ngay).' };
  }

  // ---------- Sự kiện, tin tức ----------
  async function events(s, a, now, miss) {
    const E = VST.corpEvents, day = K.vnNow(now).date, r = await E.forSymbol(s, 730), l = Array.isArray(r) ? r : (r && r.list) || [];
    const row = function (e) { return { ngay: e.d, noi_dung: E.full(e), ngay_cong_bo: e.p, anh_huong_gia_tham_chieu: E.cuts(e) || undefined }; };
    if (!l.length) miss.push('Sự kiện doanh nghiệp: nguồn không ghi sự kiện nào trong 2 năm');
    return { sap_toi: l.filter(function (e) { return e.d >= day; }).map(row), da_qua: l.filter(function (e) { return e.d < day; }).slice(-20).reverse().map(row), dang_bi_canh_bao: E.warns(l, day).map(row) };
  }
  const newsRow = function (x) { return { luc: K.iso(x.time * 1000 + 7 * HOUR) + ' ' + hm(x.time).slice(0, 5), tieu_de: x.title, tom_tat: x.summary ? String(x.summary).slice(0, 220) : undefined, bao: x.source, link: x.link }; };
  async function news(s, a, now) {
    const w = K.worldOf(s), days = K.count(a.so_ngay, 7, 28), items = await K.src.news.getDays(0, days);
    let f; if (w) f = VST.news.matcher(s, w.news && w.news.length ? w.news : [w.name]); else { const nm = (await VST.companyNames.load())[s]; f = VST.news.stockMatcher(s, VST.news.nameKeywords(nm)); }
    const l = items.filter(function (x) { return f(x.title + ' ' + (x.summary || '')); });
    return { trong: days + ' ngày gần nhất', so_tin: l.length, tin: l.slice(0, K.count(a.so_dong, 15, 60)).map(newsRow), nguon: 'Tin tổng hợp từ Vietstock, VnExpress, Đầu tư Chứng khoán… như tab Tin tức' };
  }

  // ---------- Sức mạnh giá, tác động chỉ số ----------
  async function strength(s, a, now) {
    const m = await K.market(now), res = await K.rs(now), r = res.rows.find(function (x) { return x.symbol === s; }); if (!r) return null;
    const g = res.sectors.findIndex(function (x) { return x.sector === r.sector; });
    return { phien: res.date, hang_rs: r.rs, cach_doc: '1 đến 99, cao hơn là khỏe hơn; 40% lợi suất 63 phiên, 20% mỗi kỳ 126, 189, 250 phiên, xếp hạng trong ' + res.n + ' mã', doi_hang_5_phien: r.d5, doi_hang_21_phien: r.d21, loi_suat_21_phien_pct: pct(r.r21), loi_suat_63_phien_pct: pct(r.r63), loi_suat_126_phien_pct: pct(r.r126), loi_suat_250_phien_pct: pct(r.r250),
      cach_dinh_52_tuan_pct: pct(r.off), rs_dat_dinh_moi: !!r.rsHigh, rs_dan_truoc_gia: !!r.lead, nganh: r.sector, hang_nganh: g >= 0 ? (g + 1) + '/' + res.sectors.length : null, rs_trung_vi_nganh: g >= 0 ? rnd(res.sectors[g].rs, 0) : null, gia_dong_cua_dong: dong(m.store.syms[s].c[m.store.dates.length - 1]) };
  }
  async function impact(s, a, now) {
    const d = await K.lastDay(now), x = await K.impact(d); const l = x.list.slice().sort(function (p, q) { return Math.abs(q.points) - Math.abs(p.points); }), i = l.findIndex(function (r) { return r.symbol === s; });
    if (i < 0) return { ghi_chu: s + ' không nằm trong phép tính VN-Index (không ở HOSE phiên này, hoặc nguồn thiếu số cổ phiếu).', phien: d.date };
    return { phien: d.date, diem_vnindex: rnd(l[i].points, 3), thay_doi_gia_pct: pct(l[i].pct, 2), xep_hang_anh_huong: (i + 1) + '/' + l.length, ty_trong_von_hoa_hose_pct: rnd(x.cap[s] / x.denom * 100, 2) };
  }

  // ---------- Khớp lệnh trong ngày ----------
  const ticksOf = function (s, now) { return K.memo('tick|' + s, MIN, async function () { const l = await K.src.ticks.getDay(s, Math.floor(now / 1000)); return l; }); };
  async function dayTrades(s, now) {
    const l = await K.need(K.bars(s, K.addDays(K.vnNow(now).date, -40), now), s), day = K.dayOf(l[l.length - 1].time), ref = l.length > 1 ? l[l.length - 2].close : null;
    let t = []; try { t = (await ticksOf(s, now)).filter(function (x) { return K.iso(x.time * 1000 + 7 * HOUR) === day; }); } catch (e) { /* dùng nến phút */ }
    const t0 = K.sec(day) - 7 * 3600; let m = []; if (!t.length || t[0].time > t0 + 9.3 * 3600) m = await K.src.hist.getHistoryRange(s, t0, t0 + 16 * 3600, '1').catch(function () { return []; });
    const f = t.length ? VST.overview.fillTicks(t, m, ref) : { trades: VST.overview.barTrades(m, ref), from: null }; if (!f.trades.length) throw bad('chưa có lệnh khớp nào của phiên ' + day);
    return { day: day, ref: ref, trades: f.trades, real: t.length, bars: m };
  }
  async function orders(s, a, now, miss) {
    const d = await dayTrades(s, now), n = K.count(a.so_dong, 20, 100), t = d.trades, by = {}, out = { phien: d.day, tham_chieu_dong: dong(d.ref) };
    if (K.running(await K.bars(s, K.addDays(K.vnNow(now).date, -40), now), now) && VST.SsiBoardFeed && VST.SsiBoardFeed.snapshot) {
      const q = (await VST.SsiBoardFeed.snapshot([s], { max: 5000 }).catch(function () { return {}; }))[s];
      if (q) { const lv = function (x) { return { gia_dong: dong(x.price), khoi_luong: x.vol }; }; Object.assign(out, { gia_dong: dong(q.price), gia_du_kien: q.est ? 'giá dự kiến khớp của đợt ATO, ATC' : undefined, thay_doi_pct: rnd(q.pct), tong_khoi_luong: q.totalVol, du_mua: q.bids.map(lv), du_ban: q.asks.map(lv) }); } else miss.push('Ba bước giá mua bán: nguồn bảng giá không trả lời lúc này');
    } else miss.push('Ba bước giá mua bán: chỉ có trong giờ giao dịch');
    t.forEach(function (x) { const k = x.price; const g = by[k] = by[k] || { gia_dong: dong(k), khoi_luong: 0, mua_chu_dong: 0, ban_chu_dong: 0 }; g.khoi_luong += x.vol; if (x.side === 'M') g.mua_chu_dong += x.vol; if (x.side === 'B') g.ban_chu_dong += x.vol; });
    return Object.assign(out, { so_lenh_khop: d.real || null, theo_muc_gia: Object.keys(by).map(Number).sort(function (x, y) { return y - x; }).slice(0, 40).map(function (k) { return by[k]; }), lenh_gan_nhat: t.slice(-n).reverse().map(function (x) { return { luc: hm(x.time), gia_dong: dong(x.price), khoi_luong: x.vol, phia: x.side === 'M' ? 'mua chủ động' : x.side === 'B' ? 'bán chủ động' : null }; }), ghi_chu: d.real ? undefined : 'ước tính từ nến 1 phút, không phải từng lệnh' });
  }
  async function money(s, a, now) {
    const d = await dayTrades(s, now), f = VST.overview.flow(d.trades, VST.config.overview.flow), g = function (x) { return { mua_ty: ty(x.buy), ban_ty: ty(x.sell), rong_ty: ty(x.buy - x.sell), so_lenh: x.count }; };
    return { phien: d.day, chu_dong: g(f.active), lenh_lon_tu_500_trieu: d.real ? g(f.big) : null, lenh_sieu_lon_tu_2_ty: d.real ? g(f.huge) : null, tu_luc: hm(d.trades[0].time), den_luc: hm(d.trades[d.trades.length - 1].time), ghi_chu: d.real ? 'lệnh khớp thật của phiên' : 'ước tính theo nến 1 phút nên không tách được lệnh lớn' };
  }

  // ---------- Vòng quay, khối ngoại, cùng ngành, rủi ro ----------
  const RANGE = { '20p': '20d', '1n': '1y', '3n': '3y', '5n': '5y', tat_ca: '5y' }, FKHUNG = { '20p': '20d', '1n': '1y', '3n': '5y', '5n': '5y', tat_ca: 'all' };
  async function turnover(s, a, now) {
    const T = VST.turnover, sh = await K.shares(), id = T.RANGES.find(function (r) { return r.id === RANGE[a.khung]; }) || T.RANGES[0], rid = id.id; if (!sh[s]) return null;
    const daily = T.symbolDaily((await K.src.turn.getSymbol(s, K.addDays(K.vnNow(now).date, -(id.days || 60) - 60))).filter(function (r) { return r.date < K.vnNow(now).date || K.vnNow(now).min >= 930; }), sh[s]), b = T.buckets(daily, rid), z = T.summary(daily, b); if (!z) return null;
    const d = await K.lastDay(now), sec = T.sectorRatios(d.rows, sh, VST.universe, 0), g = sec.find(function (x) { return x.name === info(s).sector; });
    return { phien: z.last.date, gtgd_tren_von_hoa_pct: pct(z.last.ratio, 3), gtgd_ty: ty(z.last.value), von_hoa_ty: ty(z.last.cap, 0), trung_binh_20_phien_pct: pct(z.avg20, 3), gap_trung_binh_lan: rnd(z.mult), trung_binh_nganh_pct: g ? pct(g.ratio, 3) : null, dien_bien: b.slice(-24).map(function (x) { return { tu: x.from, den: x.to, pct: pct(x.ratio, 3) }; }) };
  }
  // Lịch sử khối ngoại từ 30/8/2018 và % nước ngoài nắm từng phiên, cùng số với thẻ Khối ngoại của trang (js/foreign-own.js).
  const foreignLong = function (s, now) { return K.memo('fgn|' + s + '|' + K.vnNow(now).date, HOUR, async function () { const h = await K.src.foreign.getLong(s, now); return { rows: h.rows, days: h.days, own: await K.src.foreign.getOwnership(s, h.recs).catch(function () { return null; }) }; }); };
  async function foreign(s, a, now, miss) {
    const o = await foreignNear(s, a, now), F = VST.foreignFlow, x = await foreignLong(s, now).catch(function () { return null; }), rid = FKHUNG[a.khung] || '20d';
    if (!x || !x.rows.length) { if (miss) miss.push('Lịch sử khối ngoại nhiều năm và % nước ngoài nắm của ' + s); return o; }
    const own = x.own || [], z = own[own.length - 1], by = {}, res = o || {}; own.forEach(function (r) { by[r.date] = r.own; });
    if (!own.length) miss.push('% nước ngoài nắm của ' + s + ' từng phiên'); else {
      res.nuoc_ngoai_nam = { ngay: z.date, pct: rnd(z.own), toi_da_pct: rnd(z.limit, 1), co_so_tu: own[0].date, cach_tinh: '(room tối đa − room còn lại) / số cổ phiếu niêm yết lúc đó; ngày nguồn hỏng thì để trống' };
      if (res.room && res.room.ngay === z.date) { res.room.nuoc_ngoai_dang_nam_pct = rnd(z.own); res.room.toi_da_pct = rnd(z.limit, 1); } // cùng một số với đường %
      (res.tung_phien || []).forEach(function (r) { r.nuoc_ngoai_nam_pct = by[r.ngay] == null ? null : rnd(by[r.ngay]); });
    }
    if (rid === '20d') { res.lich_su_dai = 'thêm khung 1n (từng tuần), 5n (từng tháng) hoặc tat_ca (từng quý, từng năm, từ 2018)'; return res; }
    const rg = F.range(rid), b = F.buckets(x.rows, rid), t = F.total(b), last = b[b.length - 1], have = {}, line = function (k) { return function (c) { const w = VST.foreignOwn.at(own, c.from, c.to); return [F.nameOf(c, k), c.from, c.to, c.n, ty(c.buyVal), ty(c.sellVal), ty(c.net), w ? rnd(w.own) : null]; }; };
    x.days.forEach(function (d) { have[d] = true; }); const lack = (await K.bars(s, b[0].from, now).catch(function () { return []; })).map(function (q) { return K.dayOf(q.time); }).filter(function (d) { return d >= b[0].from && d < last.to && !have[d]; });
    res.lich_su = { tu: b[0].from, den: last.to, mua_ty: ty(t.buyVal), ban_ty: ty(t.sellVal), rong_ty: ty(t.net), moi_dong_la: 'một ' + F.UNIT[rg.bucket], cot: ['kỳ', 'từ', 'đến', 'số phiên', 'mua tỷ', 'bán tỷ', 'ròng tỷ', '% nước ngoài nắm cuối kỳ'], dong: b.map(line(rg.bucket)), tung_nam: rid === '1y' ? undefined : F.group(x.rows.filter(function (r) { return r.date >= b[0].from; }), 'year').map(line('year')),
      so_phien_khong_du_so: lack.length, cac_phien_khong_du_so_gan_nhat: lack.slice(-10), nguon: 'VNDirect, có từ 30/08/2018 hoặc ngày lên sàn' };
    return res;
  }
  async function foreignNear(s, a, now) {
    const n = K.count(a.so_phien, 20, 60), ov = VST.overview, r = await K.src.foreign.getHistory(s, n), l = await K.bars(s, K.addDays(K.vnNow(now).date, -Math.ceil(n * 1.6) - 15), now), z = ov.foreign(r.rows), sh = await K.shares().catch(function () { return {}; }), room = ov.foreignRoom(r.rows, sh[s]); if (!z) return null;
    return { rong_phien_cuoi_ty: ty(z.last.net), phien_cuoi: ov.dateKey(z.last.time), rong_5_phien_ty: ty(z.sum5), rong_20_phien_ty: n >= 20 ? ty(z.sum20) : null, so_phien_lien_tiep: z.streak, room: room ? { ngay: ov.dateKey(room.time), con_mua_duoc_cp: room.left, da_dung_pct: rnd(room.usedPct), nuoc_ngoai_dang_nam_pct: rnd(room.own), toi_da_pct: rnd(room.limit) } : null,
      tung_phien: ov.foreignDays(r.rows, l, null, n).map(function (x) { return { ngay: ov.dateKey(x.time), mua_ty: ty(x.buyVal), ban_ty: ty(x.sellVal), rong_ty: ty(x.net), thieu: x.missing || undefined }; }), nguon: r.source + (r.backup ? ' (số dự phòng)' : '') };
  }
  async function peersOf(s, now) {
    const sec = info(s).sector, all = await K.src.fund.getAllRatios(), d = await K.lastDay(now), syms = VST.universe.all.filter(function (x) { return info(x).sector === sec; }), px = {}; syms.forEach(function (x) { if (d.rows[x]) px[x] = d.rows[x].close; });
    return { sec: sec, all: all, d: d, syms: syms, px: px };
  }
  async function peers(s, a, now) {
    const p = await peersOf(s, now), r = VST.overview.peers(s, p.syms, p.all, p.px, K.count(a.so_dong, 10, 40)); if (!r.rows.length) return null;
    const v = await K.src.fund.getValuations(r.rows.map(function (x) { return x.symbol; })).catch(function () { return {}; });
    const f = function (x) { return { von_hoa_ty: x.mcap == null ? undefined : ty(x.mcap, 0), roe_pct: pct(x.roe), roa_pct: pct(x.roa), bien_lai_gop_pct: pct(x.grossMargin), no_tren_von: rnd(x.debtToEquity), co_tuc_pct: pct(x.dividendYield) }; };
    return { nganh: p.sec, hang_von_hoa: r.rank ? r.rank + '/' + r.count : null, gia_phien: p.d.date, ky_bao_cao: p.all[s] ? p.all[s].period : null, ma: r.rows.map(function (x) { const q = v[x.symbol] || {}; return Object.assign({ ma: x.symbol, gia_dong: dong(x.price) }, f(x), { pe: rnd(q.pe), pb: rnd(q.pb) }); }), trung_vi_nganh: f(r.median) };
  }
  async function risk(s, a, now) {
    const from = K.addDays(K.vnNow(now).date, -3700), g = await Promise.all([K.need(K.bars(s, from, now), s), K.bars('VNINDEX', from, now)]), r = VST.overview.risk(g[0], g[1]), w = VST.overview.range52(g[0]); if (!r) return null;
    const P = VST.overview.perf(g[0]), X = VST.overview.perf(g[1]);
    return { phien: K.dayOf(g[0][g[0].length - 1].time), so_phien: r.sessions, bien_dong_tuan_pct: pct(r.weekVol), bien_dong_nam_pct: pct(r.annVol), sut_giam_lon_nhat_pct: pct(r.maxDrawdown), beta: rnd(r.beta), vnindex_bien_dong_tuan_pct: pct(r.idxWeekVol), vnindex_sut_giam_lon_nhat_pct: pct(r.idxMaxDrawdown),
      vung_52_tuan: { cao_nhat_dong: dong(w.hi), thap_nhat_dong: dong(w.lo), cach_dinh_pct: pct(w.fromHigh), cach_day_pct: pct(w.fromLow) }, hieu_suat: P.map(function (x, i) { return { ky: x.label, ma_pct: pct(x.pct), vnindex_pct: pct(X[i].pct) }; }) };
  }

  // ---------- Bông tuyết, tín hiệu chiến lược, báo cáo ----------
  async function snowData(s, now) {
    const l = await K.bars(s, K.addDays(K.vnNow(now).date, -60), now), price = l.length ? l[l.length - 1].close : null, SF = VST.snowflake;
    const j = M.host && M.host.file ? await K.memo('snow', HOUR, async function () { return JSON.parse(new TextDecoder().decode(await M.host.file('powerrank', 'snowflake.json'))); }).catch(function () { return null; }) : null, u = j && SF.unpack(j);
    if (u && u.items[s]) { const m = SF.withPrice(u.items[s], price || u.items[s].price); return { m: m, src: 'bộ file FiinPro của Xếp hạng cơ bản' + (u.savedAt ? ', lưu ngày ' + K.iso(u.savedAt + 7 * HOUR) : '') }; }
    const p = await peersOf(s, now), ps = p.syms.filter(function (x) { return x !== s && p.all[x]; }).map(function (x) { return p.all[x]; }), top = ps.slice().sort(function (x, y) { return (+y.shares || 0) - (+x.shares || 0); }).slice(0, 60).map(function (x) { return x.symbol; });
    const g = await Promise.all([K.src.fund.getValuation(s).catch(function () { return null; }), ps.length >= 3 ? K.src.fund.getValuations(top).catch(function () { return null; }) : null]);
    if (!p.all[s] && !g[0]) return null; return { m: SF.fromFree({ symbol: s, sector: p.sec, ratio: p.all[s], val: g[0], price: price, peers: ps, peerVals: g[1] }), src: 'số liệu miễn phí (mã không có trong bộ file FiinPro)' };
  }
  const snowScore = function (m) { return VST.snowflake.score(m, Object.assign({}, VST.config.snowflake || {}, { noPro: true })); };
  async function snow(s, a, now) {
    const d = await snowData(s, now); if (!d) return null; const r = snowScore(d.m);
    return { tong_diem: r.total + '/' + r.known, cach_doc: 'mỗi trục 6 mục đạt hoặc không đạt; mẫu số là số mục có số liệu', ky: d.m.period || null, truc: r.axes.map(function (x) { return { truc: x.full, dat: x.score + '/' + x.known, muc: x.checks.map(function (c) { return { muc: c.label, dat: c.pass == null ? null : !!c.pass, so_lieu: c.info || undefined }; }) }; }), nguon: d.src };
  }
  async function signalsOf(s, a, now) {
    const B = VST.backtest, from = K.addDays(K.vnNow(now).date, -1900), l = await K.need(K.bars(s, from, now), s), ix = await K.bars('VNINDEX', from, now), all = String(a.chien_luoc || '').toLowerCase() === 'tat_ca', ids = all ? Object.keys(B.STRATEGIES).filter(function (id) { const x = B.STRATEGIES[id]; return !x.derivativeOnly && !x.intraday; }) : VST.config.signals.defaultStrategies.concat(Object.keys(VST.strategyFacts.SCORED).filter(function (id) { return VST.strategyFacts.scored(id).good; }));
    const n = K.count(a.so_phien, 60, 250), got = VST.signals.find(l, Array.from(new Set(ids)).map(function (id) { return { id: id }; }), n, { index: ix }), m = all ? 40 : 30;
    return { trong: n + ' phiên gần nhất', so_chien_luoc_quet: new Set(ids).size, so_tin_hieu: got.length, tin_hieu: got.slice(0, m).map(function (g) { const e = VST.signals.evaluate(g, l, null, { nextOpen: true, cost: 0.004 }), f = VST.strategyFacts.get(g.strategy); return { ngay: K.dayOf(g.time), chien_luoc: B.STRATEGIES[g.strategy].name, ma_chien_luoc: g.strategy, chieu: g.side === 'buy' ? 'mua' : 'bán', gia_dong: dong(g.price), tu_do_den_nay_pct: pct(e.change), lai_lo_neu_theo_pct: pct(e.pnl), so_phien_da_qua: e.sessions, do_tren_gia_that: f ? f.label : undefined }; }),
      ghi_chu: all ? 'quét mọi chiến lược ngày của web' : 'quét hai chiến lược còn lợi thế và các chiến lược dùng tốt trên mã điểm cao; chien_luoc = "tat_ca" để quét hết', dong_thuan_mua_3_phien: VST.strategyFacts.agree(l).map(function (id) { return B.STRATEGIES[id].name; }) };
  }
  async function report(s, a, now, miss) {
    const from = K.addDays(K.vnNow(now).date, -1900), ov = VST.overview, g = await Promise.all([K.need(K.bars(s, from, now), s), K.bars('VNINDEX', from, now)]), l = g[0], ix = g[1], u = info(s); if (l.length < 60) throw bad('mã chưa đủ 60 phiên giao dịch');
    const soft = function (p, label) { return p.catch(function () { miss.push('Báo cáo: ' + label); return null; }); };
    const r = await Promise.all([soft(K.src.fund.getRatios(s), 'chỉ số tài chính'), soft(K.src.fund.getValuation(s), 'P/E, P/B hiện tại'), soft(snowData(s, now), 'bông tuyết'), soft(K.bars(s, '2000-01-01', now).then(function (b) { return K.funds(s, b).then(function (f) { return { b: b, f: f.f }; }); }), 'lịch sử định giá'), soft(K.src.foreign.getHistory(s, 20), 'khối ngoại'), a.nhanh ? null : soft(K.rs(now), 'hạng RS')]);
    const q = ov.quote(l), band = function (m) { const f = r[3] && r[3].f[m]; return f && f.length ? VST.peBands.compute(r[3].b, f, { span: '5Y', metric: m }) : null; }, F = VST.fearGreed, fg = F.at(F.computeSymbol({ bars: K.closed(l, now), index: K.closed(ix, now), symbol: s, isIndex: false }));
    const tech = VST.techReport.analyze(l, { symbol: s, exchange: u.exchange || 'hose', index: ix, cfg: { chartBars: 180 }, now: Math.floor(now / 1000) }), sn = r[2] ? snowScore(r[2].m) : null, rs = r[5] && r[5].rows.find(function (x) { return x.symbol === s; });
    const R = VST.symbolReport.build({ rs: rs ? { rs: rs.rs } : null, symbol: s, exchange: SAN[u.exchange] || '', industry: u.industry || '', bars: l, index: ix, quote: q, tech: tech, fund: ov.fundamentals(r[0], r[1], q.price), snow: sn, ind: r[2] && r[2].m.ind ? { pe: r[2].m.ind.pe, pb: r[2].m.ind.pb } : null, bands: { pe: band('pe'), pb: band('pb') }, fg: fg ? { value: fg.value, label: fg.label } : null, foreign: r[4] ? ov.foreignDays(r[4].rows, l, null, 20).filter(function (x) { return !x.missing; }) : null, created: Math.floor(now / 1000) });
    if (!R) return null; R.missing.forEach(function (x) { miss.push('Báo cáo, nhóm ' + x + ': thiếu số liệu nên chia lại trọng số'); });
    const NM = { tech: 'ky_thuat', fund: 'co_ban', value: 'dinh_gia', flow: 'dong_tien' }, lv = function (x) { return { gia_dong: dong(x.price != null ? x.price : x.p != null ? x.p : x.v), co_so: x.basis || x.label || x.src || undefined }; };
    return { phien: K.dayOf(l[l.length - 1].time), gia_dong: dong(q.price), ket_luan: R.verdict.label, diem: R.total, trong_so: '40% kỹ thuật, 25% cơ bản, 20% định giá, 15% dòng tiền', diem_nhom: Object.keys(NM).reduce(function (o, k) { o[NM[k]] = R.groups[k] ? R.groups[k].score : null; return o; }, {}), nhan_dinh: R.text.map(function (x) { return x.head + ': ' + x.text; }),
      hieu_suat: R.perf.map(function (x) { return { ky: x.label, ma_pct: pct(x.sym), vnindex_pct: pct(x.ix) }; }), xu_huong: tech.state.label + ' (' + tech.state.sub + ')', khang_cu: (tech.res || []).slice(0, 4).map(lv), ho_tro: (tech.sup || []).slice(0, 4).map(lv), so_hai_tham_lam: fg ? { diem: fg.value, muc: fg.label } : null, kich_ban: (tech.scenarios || []).map(function (x) { return { ten: x.title.replace(/^KỊCH BẢN \d — /, ''), xac_suat_pct: x.prob, dien_giai: x.rows.map(function (r) { return r.join(': '); }) }; }), cach_doc_kich_ban: 'xác suất chấm theo quy tắc cố định, không phải tỷ lệ thắng đã đo; giá trong câu chữ là nghìn đồng' };
  }

  const MUC = {
    lanh_dao: ['Lãnh đạo, cổ đông mua bán', insiders], co_dong: ['Cổ đông đang nắm', owners], su_kien: ['Sự kiện doanh nghiệp', events], tin_tuc: ['Tin tức', news], suc_manh_gia: ['Sức mạnh giá RS', strength], tac_dong: ['Tác động lên VN-Index', impact], so_lenh: ['Sổ lệnh, khớp lệnh', orders], dong_tien: ['Dòng tiền trong phiên', money],
    vong_quay: ['Vòng quay vốn hóa', turnover], khoi_ngoai: ['Khối ngoại nhiều năm, % nước ngoài nắm, room', foreign], cung_nganh: ['Cùng ngành', peers], rui_ro: ['Hiệu suất và rủi ro', risk], bong_tuyet: ['Bông tuyết cơ bản', snow], tin_hieu: ['Tín hiệu chiến lược', signalsOf], bao_cao: ['Báo cáo 1 trang', report],
  };
  const DEF = ['lanh_dao', 'co_dong', 'su_kien', 'tin_tuc', 'khoi_ngoai', 'cung_nganh', 'rui_ro'];
  async function profile(a, now) {
    const s = K.anyCode(a.ma), w = K.worldOf(s), names = Object.keys(MUC); let ask = K.choose(a.muc, names, w ? ['tin_tuc'] : DEF); const miss = [], notes = [];
    if (w || K.isIndex(s)) { const no = ask.filter(function (x) { return x !== 'tin_tuc' && !(x === 'rui_ro' && !w); }); if (no.length) throw bad('Các mục ' + no.join(', ') + ' chỉ có cho cổ phiếu Việt Nam. Mã ' + s + ': dùng thi_truong_the_gioi, chi_bao_ky_thuat hoặc phan_tich_ma.'); }
    const nm = w ? w.name : K.isIndex(s) ? K.nameOf(s) : (await VST.companyNames.load().catch(function () { return {}; }))[s] || null, u = info(s);
    const out = await K.parts(ask.map(function (k) { return [k, MUC[k][0], function () { return MUC[k][1](s, a, now, miss); }]; }), miss);
    if (ask.indexOf('lanh_dao') >= 0 || ask.indexOf('co_dong') >= 0) notes.push('Giao dịch của lãnh đạo và cổ đông chỉ nêu sự việc theo công bố, chưa đo được là có giúp chọn mã hay không.');
    if (ask.indexOf('suc_manh_gia') >= 0 || ask.indexOf('bao_cao') >= 0) notes.push('Hạng RS và báo cáo tính theo giá đóng cửa phiên đã chốt gần nhất.');
    return Object.assign({ ma: s, ten: nm, san: w ? undefined : SAN[u.exchange], nganh: u.sector, nhom_nganh: u.industry }, out, { cac_muc_khac: names.filter(function (x) { return ask.indexOf(x) < 0; }), thieu: miss, luu_y: notes, nguon: 'VNDirect, Vietcap; cách tính của trang Tổng quan mã, web ThảoChi Stock' });
  }

  // Dùng chung với market.js: hạng RS cả thị trường, tác động chỉ số.
  K.rs = function (now) { return K.market(now).then(function (m) { return K.memo('rs|' + m.last, 6 * HOUR, async function () { const d = await K.src.snap.getDay(m.last).catch(function () { return { rows: {} }; }), v = {}; Object.keys(d.rows).forEach(function (s) { v[s] = d.rows[s].value; }); const r = VST.rsRating.build(m.store, { info: VST.universe.info, value: v, index: m.index.map(function (b) { return { date: K.dayOf(b.time), close: b.close }; }) }); if (!r) throw new Error('thiếu giá để xếp hạng'); return r; }); }); };
  K.impact = function (d) { return K.memo('impact|' + d.date, 6 * HOUR, async function () { const sh = await K.shares(), l = d.index, rows = Object.keys(d.rows).map(function (s) { return d.rows[s]; }).filter(function (r) { return r.exchange === 'hose' && /^[A-Z0-9]{3}$/.test(r.symbol); }).map(function (r) { return { symbol: r.symbol, ref: r.ref, price: r.close }; }), x = VST.impact.vnindex(rows, sh, l[l.length - 2].close), cap = {}; rows.forEach(function (r) { if (sh[r.symbol]) cap[r.symbol] = r.ref * sh[r.symbol]; }); return { list: x.list, total: x.total, denom: x.denom, cap: cap, missing: x.missing, change: l[l.length - 1].close - l[l.length - 2].close }; }); };
  Object.assign(K, { numbers: numbers, deal: deal, scanned: scanned, newsRow: newsRow, pct: pct, dong: dong, SAN: SAN, snowScore: snowScore });

  M.add([{ name: 'ho_so_ma', title: 'Hồ sơ một mã', run: profile,
    description: 'Mọi thẻ của trang Tổng quan một cổ phiếu Việt Nam. Chọn bằng muc (nhiều mục cách nhau dấu phẩy): ' + Object.keys(MUC).map(function (k) { return k + ' = ' + MUC[k][0]; }).join('; ') + '. Lãnh đạo, người liên quan, cổ đông lớn đăng ký hoặc đã mua bán bao nhiêu: lanh_dao; ai đang nắm: co_dong.',
    inputSchema: K.obj({ ma: str('Mã cổ phiếu, ví dụ HPG'), muc: str('Các mục cần lấy. Bỏ trống: ' + DEF.join(', ') + '. "tat_ca" để lấy hết (chậm hơn)'), so_dong: { type: 'integer', minimum: 1, maximum: 60, description: 'Số dòng tối đa của danh sách' }, so_ngay: { type: 'integer', minimum: 1, maximum: 28, description: 'Số ngày tin tức, mặc định 7' }, so_phien: { type: 'integer', minimum: 1, maximum: 250, description: 'Số phiên của khối ngoại (20) hoặc tín hiệu (60)' },
      khung: { type: 'string', enum: Object.keys(RANGE), description: 'Khung của vong_quay (tối đa 5n) và khoi_ngoai (20p, 1n, 5n, tat_ca = từ 2018)' }, chien_luoc: str('Mục tin_hieu: "tat_ca" để quét mọi chiến lược') }, ['ma']) }]);
  // Danh sách mục, cho bảng đối chiếu (coverage.json, tests/mcp-coverage.test.js).
  M.sections = Object.assign(M.sections || {}, { ho_so_ma: Object.keys(MUC) });
})(typeof window !== 'undefined' ? window : globalThis);
