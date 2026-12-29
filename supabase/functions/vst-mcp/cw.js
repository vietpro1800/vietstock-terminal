// Ba công cụ về chứng quyền (CW) và phái sinh VN30: chung_quyen (tra, lọc, xếp hạng), ban_tin_cw (bộ số viết bản tin), phai_sinh (bốn hợp đồng VN30).
// Phép tính dùng đúng js/warrants.js, js/futures.js, js/cw-bulletin.js của trang Chứng quyền & Phái sinh. Số liệu: API finfo VNDirect, đọc cả thị trường mỗi loại một lượt:
//   derivatives (derType CW)     điều khoản: giá thực hiện, tỷ lệ (đã điều chỉnh cổ tức), ngày giao dịch cuối, đáo hạn. Hỏng thì dùng js/warrants-data.js và nói rõ ngày của bảng đó.
//   derivative_prices            giá, khối lượng, giá trị khớp từng phiên; hợp đồng tương lai có thêm khối lượng mở (openInterest). Trong phiên khối lượng mở là 0 = chưa có, không phải bằng 0.
//   foreigns, proprietary_trading  khối ngoại, tự doanh. Mỗi CW còn một dòng trùng loại EW trong foreigns nên luôn lọc type.
// Khối lượng mở ghi đúng ngày cuối phiên. Bảng giá SSI trong giờ (bản chép sẵn ở js/futures.js) hiện số của phiên LIỀN TRƯỚC, nên số "22/12" trên trang web là số cuối 21/12.
// Kiểm thử: node tests/mcp-cw.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, W = VST.warrants, F = VST.futures;
  const rnd = K.rnd, bad = K.bad, num = K.num, str = K.str, vnNow = K.vnNow, addDays = K.addDays, MIN = K.MIN, HOUR = K.HOUR;
  const CFG = VST.config.warrants, CW = /^C[A-Z0-9]{3}\d{4}$/, VN30 = /^41I1/;
  const pc = function (v, d) { return v == null || !isFinite(v) ? null : rnd(v * 100, d == null ? 1 : d); };
  const tr = function (v) { return v == null ? null : rnd(v / 1e6, 1); }, ty = function (v) { return K.ty(v, 2); };
  const sum = function (l, f) { return l.reduce(function (s, x) { return s + (f(x) || 0); }, 0); };
  const ISSUER = { KISVN: 'KIS', VPBS: 'VPBANKS' }; // tên VNDirect ghi khác js/warrants.js

  // ---------- Tải ----------
  // Các dòng giá một loại (CW | FU) từ `back` ngày trước tới phiên cần xem → { day, rows (cũ → mới), today }. Phiên = ngày cuối cùng có khớp lệnh.
  async function prices(type, ngay, back, now) {
    const t = vnNow(now), want = ngay == null || ngay === '' ? null : K.day10(ngay); if (ngay && !want) throw bad('Ngày ghi dạng 2026-12-28.');
    if (want && want > t.date) throw bad('Ngày ' + want + ' chưa tới.');
    const end = want || t.date, q = function (range, ttl) { return K.get('derivative_prices', 'type:' + type + '~date:' + range, '&size=15000&fields=code,deriCode,date,close,change,pctChange,openInterest,nmVolume,nmValue,ptVolume,ptValue', ttl); };
    const old = q('gte:' + addDays(end, -back) + '~date:lte:' + addDays(end, -1), HOUR), last = q(end, end < t.date ? HOUR : t.min >= 8 * 60 && t.min < 18 * 60 ? MIN : 10 * MIN);
    const rows = (await old).concat(await last).filter(function (r) { return r.code && K.day10(r.date) && (type === 'CW' ? CW : VN30).test(r.code); }).map(function (r) { return { s: r.code, alias: r.deriCode || null, d: K.day10(r.date), c: num(r.close), chg: num(r.change), pct: num(r.pctChange), oi: num(r.openInterest), v: num(r.nmVolume) || 0, val: num(r.nmValue) || 0, pt: num(r.ptVolume) || 0, ptVal: num(r.ptValue) || 0 }; });
    const on = {}; rows.forEach(function (r) { if (r.v > 0) on[r.d] = 1; }); const days = Object.keys(on).sort(), day = days[days.length - 1];
    if (!day) throw bad('Nguồn chưa có phiên nào tới ngày ' + end + '.');
    if (want && day !== want) throw bad('Ngày ' + want + ' không có phiên giao dịch. Phiên gần nhất trước đó: ' + day + '.');
    // Phiên cũ được hỏi đích danh thì tính thời hạn từ cuối phiên đó; còn lại tính từ lúc hỏi như trang web.
    return { day: day, days: days, rows: rows.filter(function (r) { return r.d <= day; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }), at: want && want < t.date ? Date.parse(day + 'T08:00:00Z') : now, ttl: day < t.date ? 10 * MIN : MIN };
  }
  const running = function (day, now) { return K.state(day, now) !== K.state('2000-01-01', now); };
  const LATE = 'Trong phiên giá, khối lượng chứng quyền của nguồn chậm bảng điện vài phút.', late = function (day, now, l) { return running(day, now) ? [LATE].concat(l) : l; };
  const flow = function (table, type, day, ttl, miss, label) {
    const fr = table === 'foreigns';
    return K.soft(K.get(table, 'type:' + type + (fr ? '~tradingDate:' : '~date:') + day, '&size=5000&fields=code,' + (fr ? 'tradingDate,buyVol,sellVol,netVol,buyVal,sellVal,netVal' : 'date,buyingVol,sellingVol,netVol,buyingVal,sellingVal,netVal'), ttl), miss, label)
      .then(function (l) { return l.map(function (r) { return { s: r.code, d: K.day10(r.tradingDate || r.date), bv: num(r.buyVol != null ? r.buyVol : r.buyingVol) || 0, sv: num(r.sellVol != null ? r.sellVol : r.sellingVol) || 0, nv: num(r.netVol) || 0, b: num(r.buyVal != null ? r.buyVal : r.buyingVal) || 0, x: num(r.sellVal != null ? r.sellVal : r.sellingVal) || 0, n: num(r.netVal) || 0 }; }); });
  };
  // Số phiên còn giao dịch được: tính cả hôm nay khi chưa đóng cửa.
  function left(last, at) { const n = F.sessionsLeft(last, at); return n > 0 && VST.marketClock.isTradingDay(at) && vnNow(at).min >= 14 * 60 + 45 ? n - 1 : n; }

  async function terms(day, miss) {
    let map = null, from = 'VNDirect, đọc trực tiếp nên đã gồm mã mới và các lần điều chỉnh cổ tức', date = null;
    try {
      const l = await K.get('derivatives', 'derType:CW~lastTradingDate:gte:' + day, '&size=5000&fields=code,cwType,issuer,exercisePrice,exerciseRatio,expiryDate,lastTradingDate,firstTradingDate,underlyingAsset', HOUR);
      map = W.parseSsi({ data: l.map(function (r) { return { stockSymbol: r.code, underlyingSymbol: r.underlyingAsset, issuerName: ISSUER[r.issuer] || r.issuer, coveredWarrantType: r.cwType, exercisePrice: r.exercisePrice, exerciseRatio: r.exerciseRatio, maturityDate: r.expiryDate, lastTradingDate: r.lastTradingDate, firstTradingDate: r.firstTradingDate }; }) }).terms;
    } catch (e) { /* dùng bảng chép sẵn */ }
    if (!map || !Object.keys(map).length) {
      const t = VST.warrantTerms; map = W.parseTerms(t.text); date = t.date; from = 'bảng chép sẵn của web ngày ' + t.date;
      miss.push('Điều khoản chứng quyền: không tải được bản mới, đang dùng ' + from + '; mã niêm yết hoặc điều chỉnh sau ngày đó có thể thiếu hoặc sai');
    }
    return { list: Object.keys(map).map(function (k) { return map[k]; }).filter(function (t) { return t.last >= day && !(t.first && t.first > day); }), from: from, date: date };
  }
  // Giá cổ phiếu cơ sở ~130 ngày: một lượt cho mọi mã, hỏng thì từng mã.
  async function unders(syms, day, now) {
    const from = addDays(day, -CFG.days), out = {}; let l = [];
    try { l = await K.get('stock_prices', 'code:' + syms.join(',') + '~date:gte:' + from + '~date:lte:' + day, '&size=8000&fields=code,date,adClose,close', day < vnNow(now).date ? HOUR : MIN); } catch (e) { l = []; }
    if (l.length) l.forEach(function (r) { const c = num(r.adClose) || num(r.close); if (c > 0) (out[r.code] = out[r.code] || []).push([K.day10(r.date), c]); });
    else (await K.pool(syms, 5, function (s) { return K.bars(s, from, now); })).forEach(function (b, i) { if (!(b instanceof Error)) out[syms[i]] = b.map(function (x) { return [K.dayOf(x.time), x.close]; }).filter(function (x) { return x[0] <= day; }); });
    const info = {};
    Object.keys(out).forEach(function (s) { const a = out[s].sort(function (x, y) { return x[0] < y[0] ? -1 : 1; }), c = a.map(function (x) { return x[1]; }), n = c.length; info[s] = { S: Math.round(c[n - 1] * 1000), chg: n > 1 ? c[n - 1] / c[n - 2] - 1 : null, hv20: W.histVol(c, 20), hv60: W.histVol(c, 60) }; });
    return info;
  }

  // Cả thị trường CW của một phiên, mỗi dòng như bảng trên trang web (compute ở js/warrants-page.js). Giá trị giao dịch lấy số thật của sở, trang web ước bằng khối lượng × giá.
  async function market(ngay, now) {
    const p = await prices('CW', ngay, 35, now);
    return K.memo('cw|' + p.day + '|' + (p.at === now ? vnNow(now).date : 'cu'), p.ttl, async function () {
      const miss = [], got = await Promise.all([terms(p.day, miss), flow('foreigns', 'CW', p.day, p.ttl, miss, 'Khối ngoại chứng quyền'), flow('proprietary_trading', 'CW', p.day, p.ttl, miss, 'Tự doanh chứng quyền')]);
      const by = {}; p.rows.forEach(function (r) { (by[r.s] = by[r.s] || []).push(r); });
      const t = got[0], info = await unders(Array.from(new Set(t.list.map(function (x) { return x.under; }))), p.day, now), fr = {}, pr = {}; got[1].forEach(function (r) { fr[r.s] = r; }); got[2].forEach(function (r) { pr[r.s] = r; });
      const rows = t.list.map(function (x) {
        const u = info[x.under] || {}, b = by[x.sym] || [], l = b[b.length - 1], on = l && l.d === p.day, m = b.slice(-20), price = l && l.c > 0 ? Math.round(l.c * 100) * 10 : null;
        return Object.assign({}, x, W.analyze(x, { price: price, S: u.S, sigma: u.hv60 || u.hv20, r: CFG.rate, now: p.at }), { chg: on && l.v > 0 && l.pct != null ? l.pct / 100 : price ? 0 : null, vol: on ? l.v : price ? 0 : null, value: on ? l.val : price ? 0 : null, avgValue: m.length ? sum(m, function (y) { return y.val; }) / m.length : null, underChg: u.chg, hv20: u.hv20, hv60: u.hv60, bars: b, left: left(x.last, p.at), nn: fr[x.sym] || null, td: pr[x.sym] || null });
      });
      W.peerGaps(rows, CFG.rate);
      const known = {}; t.list.forEach(function (x) { known[x.sym] = 1; });
      const lost = p.rows.filter(function (r) { return r.d === p.day && !known[r.s]; }).map(function (r) { return r.s; }).sort(); if (lost.length) miss.push('Chưa có giá thực hiện, tỷ lệ, ngày đáo hạn: ' + lost.slice(0, 40).join(', ') + (lost.length > 40 ? ' và ' + (lost.length - 40) + ' mã khác' : ''));
      const noU = Object.keys(rows.reduce(function (o, r) { if (!r.S) o[r.under] = 1; return o; }, {})); if (noU.length) miss.push('Giá cổ phiếu cơ sở: ' + noU.join(', '));
      return { day: p.day, days: p.days, at: p.at, raw: p.rows, rows: rows, miss: miss, terms: t, nn: got[1], td: got[2] };
    });
  }

  // ---------- 1. Tra, lọc, xếp hạng ----------
  const STATE = { trong_gia: 'itm', ngang_gia: 'atm', ngoai_gia: 'otm' }, TEN = { itm: 'trong giá', atm: 'ngang giá', otm: 'ngoài giá' };
  const SORT = { gtgd: ['value', 'desc', 'giá trị giao dịch phiên'], khoi_luong: ['vol', 'desc', 'khối lượng phiên'], tang: ['chg', 'desc', 'tăng mạnh nhất'], giam: ['chg', 'asc', 'giảm mạnh nhất'], re_so_ly_thuyet: ['diff', 'asc', 'rẻ nhất so với giá lý thuyết'], re_cung_co_so: ['peer', 'asc', 'rẻ nhất so với mã cùng cơ sở'], gan_hoa_von: ['toBreakeven', 'asc', 'cần tăng ít nhất để hòa vốn'], don_bay: ['effLev', 'desc', 'đòn bẩy hiệu dụng cao nhất'], sap_dao_han: ['days', 'asc', 'đáo hạn sớm nhất'], han_dai: ['days', 'desc', 'kỳ hạn dài nhất'] };
  function row(r) {
    return { ma: r.sym, co_so: r.under, to_chuc_phat_hanh: r.issuer, loai: r.type === 'P' ? 'quyền bán' : undefined, gia_dong: r.price, thay_doi_pct: pc(r.chg), khoi_luong: r.vol, gtgd_trieu: tr(r.value), gtgd_tb20_trieu: tr(r.avgValue), khoi_ngoai_rong_trieu: r.nn ? tr(r.nn.n) : null,
      gia_co_so_dong: r.S, co_so_thay_doi_pct: pc(r.underChg, 2), gia_thuc_hien_dong: r.strike, ty_le: r.ratio + ':1', trang_thai: TEN[r.state] || null, hoa_von_dong: r.breakeven == null ? null : Math.round(r.breakeven), can_tang_de_hoa_von_pct: pc(r.toBreakeven),
      don_bay_hieu_dung: rnd(r.effLev, 1), gia_ly_thuyet_dong: rnd(r.theo, 0), so_ly_thuyet_pct: r.ivWeak ? null : pc(r.diff), so_ma_cung_co_so_pct: pc(r.peer), ngay_gd_cuoi: r.last, ngay_dao_han: r.maturity, so_ngay_toi_dao_han: r.days, so_phien_con: r.left };
  }
  function deep(r, all) {
    return Object.assign(row(r), { bien_dong_ngu_y_pct: pc(r.iv, 0), gia_cham_muc_thap_nhat: r.ivWeak || undefined, bien_dong_lich_su_pct: pc(r.sigma, 0), delta: rnd(r.delta, 2), mat_gia_moi_ngay_pct: r.ivWeak ? null : pc(r.thetaPct), xac_suat_hoa_von_pct: pc(r.probBe, 0), tu_doanh_rong_trieu: r.td ? tr(r.td.n) : null, ngay_gd_dau: r.first,
      nhan_xet: W.notes(r).map(function (n) { return n.text; }), nam_phien_gan_nhat: r.bars.slice(-5).map(function (b) { return { ngay: b.d, gia_dong: Math.round(b.c * 1000), khoi_luong: b.v, gtgd_trieu: tr(b.val) }; }),
      ma_tuong_tu: W.alternatives(all, r.sym, 4).filter(function (x) { return x.sym !== r.sym; }).map(function (x) { return { ma: x.sym, gia_dong: x.price, can_tang_de_hoa_von_pct: pc(x.toBreakeven), so_ma_cung_co_so_pct: pc(x.peer), so_ngay_toi_dao_han: x.days, gtgd_trieu: tr(x.value) }; }) });
  }
  const NOTE = ['Giá lý thuyết tính bằng Black-Scholes với biến động 60 phiên của cổ phiếu cơ sở và lãi suất ' + rnd(CFG.rate * 100, 1) + '% mỗi năm, như trang Chứng quyền & Phái sinh; dương là đắt, âm là rẻ. so_ma_cung_co_so_pct so với mức các mã cùng cổ phiếu đang giao dịch.',
    'Giá trị giao dịch là số khớp lệnh thật; trang web ước bằng khối lượng × giá cuối nên lệch nhẹ.', 'Số ngày, số phiên còn lại tính theo ngày đáo hạn và ngày giao dịch cuối; số phiên gồm cả hôm nay khi chưa đóng cửa.'];
  const src = function (m) { return { dieu_khoan: m.terms.from, nguon: K.SOURCE }; };
  function codes(v) {
    const l = Array.from(new Set((Array.isArray(v) ? v : String(v).split(/[\s,;]+/)).map(function (x) { return String(x).trim().toUpperCase(); }).filter(Boolean)));
    l.forEach(function (x) { if (!CW.test(x)) throw bad('Mã chứng quyền dạng CHPG2640 (chữ C, mã cổ phiếu, bốn số). Đã nhận: "' + x.slice(0, 20) + '". Muốn xem mọi chứng quyền của một cổ phiếu thì dùng co_so.'); });
    if (l.length > 20) throw bad('Mỗi lần hỏi tối đa 20 mã chứng quyền.'); return l;
  }
  async function warrants(a, now) {
    const want = a.ma == null || a.ma === '' ? null : codes(a.ma), n = K.count(a.so_dong, 15, 60), f = {}; let st = null;
    const P = a.mau_loc ? W.PRESETS.find(function (p) { return p.id === a.mau_loc; }) : null; if (a.mau_loc && !P) throw bad('Các mẫu lọc: ' + W.PRESETS.map(function (p) { return p.id + ' (' + p.label + ')'; }).join(', ') + '.');
    if (P) { Object.assign(f, P.f); st = P.state || null; }
    const own = a.dieu_kien && typeof a.dieu_kien === 'object' && !Array.isArray(a.dieu_kien) ? a.dieu_kien : {};
    Object.keys(own).forEach(function (k) { if (!W.FILTERS[k]) throw bad('Không có điều kiện "' + k.slice(0, 20) + '". Các điều kiện: ' + Object.keys(W.FILTERS).join(', ') + '.'); if (own[k] !== null) { if (!isFinite(+own[k])) throw bad('Điều kiện ' + k + ' phải là một số.'); f[k] = +own[k]; } });
    if (a.trang_thai) { st = STATE[a.trang_thai]; if (!st) throw bad('trang_thai là ' + Object.keys(STATE).join(', ') + '.'); }
    const S = SORT[a.sap_xep || (P && { cheap: 're_so_ly_thuyet', peer: 're_cung_co_so', near: 'gan_hoa_von', lever: 'don_bay', risk: 'sap_dao_han' }[P.id]) || 'gtgd']; if (!S) throw bad('sap_xep là một trong: ' + Object.keys(SORT).join(', ') + '.');
    const m = await market(a.ngay, now), live = m.rows.filter(function (r) { return !r.expired; }), head = { phien: m.day, trang_thai_phien: K.state(m.day, now) };
    if (want) {
      const miss = m.miss.filter(function (x) { return !/^Chưa có giá thực hiện/.test(x); }), hit = want.map(function (s) {
        const r = m.rows.find(function (x) { return x.sym === s; }); if (r) return deep(r, live);
        const b = m.raw.filter(function (x) { return x.s === s; }), l = b[b.length - 1]; miss.push(s + (l ? ': có giá nhưng nguồn chưa có giá thực hiện, tỷ lệ, ngày đáo hạn nên không tính được điểm hòa vốn và giá lý thuyết' : ': không có trong danh sách chứng quyền đang giao dịch phiên ' + m.day));
        return l ? { ma: s, gia_dong: Math.round(l.c * 1000), thay_doi_pct: rnd(l.pct, 1), khoi_luong: l.v, gtgd_trieu: tr(l.val) } : null;
      }).filter(Boolean);
      return Object.assign(head, { chung_quyen: hit, thieu: miss, luu_y: late(m.day, now, NOTE) }, src(m));
    }
    const under = a.co_so ? K.symbol(a.co_so) : null; if (under && !live.some(function (r) { return r.under === under; })) throw bad(under + ' không có chứng quyền nào đang giao dịch. Các mã cơ sở: ' + Array.from(new Set(live.map(function (r) { return r.under; }))).sort().join(', ') + '.');
    const issuer = a.to_chuc ? W.issuerOf(ISSUER[String(a.to_chuc).trim().toUpperCase()] || a.to_chuc) : null; if (issuer && !live.some(function (r) { return r.issuer === issuer; })) throw bad('Không có tổ chức phát hành "' + String(a.to_chuc).slice(0, 20) + '". Đang có: ' + Array.from(new Set(live.map(function (r) { return r.issuer; }))).sort().join(', ') + '.');
    let hit = W.filter(live, { under: under, issuer: issuer, state: st, f: f }); const all = hit.length;
    if (S[0] === 'chg') hit = hit.filter(function (r) { return r.vol > 0; }); if (S[0] === 'diff') hit = hit.filter(function (r) { return !r.ivWeak; });
    const rule = Object.keys(f).map(function (k) { return W.FILTERS[k].label + ' ' + String(f[k]).replace('.', ',') + (W.FILTERS[k].unit ? ' ' + W.FILTERS[k].unit : ''); }), g = under ? W.byGroup(m.rows, 'under').find(function (x) { return x.key === under; }) : null;
    return Object.assign(head, { dieu_kien: (under ? ['cơ sở ' + under] : []).concat(issuer ? ['phát hành ' + issuer] : [], st ? [TEN[st]] : [], rule), xep_theo: S[2], so_ma_dat: all, tren_tong_so: live.length,
      co_so: g ? { ma: under, gia_dong: g.S, thay_doi_pct: pc(g.underChg, 2), so_chung_quyen: g.n, gtgd_ty: ty(g.value), ty_trong_gtgd_pct: pc(g.share), bien_dong_ngu_y_trung_vi_pct: pc(g.iv, 0), bien_dong_60_phien_pct: pc(g.hv60, 0), so_ly_thuyet_trung_vi_pct: pc(g.diff) } : undefined,
      chung_quyen: W.sortRows(hit, S[0], S[1]).slice(0, n).map(row), thieu: m.miss, luu_y: late(m.day, now, NOTE) }, src(m));
  }

  // ---------- 2. Bộ số bản tin CW ----------
  const mini = function (r) { return { ma: r.sym, co_so: r.under, gia_dong: r.price, thay_doi_pct: pc(r.chg), khoi_luong: r.vol, gtgd_trieu: tr(r.value), trang_thai: TEN[r.state] || null, so_phien_con: r.left }; };
  async function bulletin(a, now) {
    const n = K.count(a.so_ma, 5, 20), m = await market(a.ngay, now), live = m.rows.filter(function (r) { return !r.expired; }), miss = m.miss.slice();
    // Tổng cả thị trường lấy từ mọi mã có giá, kể cả mã chưa có điều khoản.
    const g = {}; m.raw.forEach(function (r) { const q = g[r.d] || (g[r.d] = { v: 0, val: 0, up: 0, down: 0, flat: 0, off: 0 }); q.v += r.v; q.val += r.val; if (!(r.v > 0)) q.off++; else if (r.pct > 0) q.up++; else if (r.pct < 0) q.down++; else q.flat++; });
    const i = m.days.indexOf(m.day), t = g[m.day], pd = m.days[i - 1], p = pd ? g[pd] : null, back = m.days.slice(Math.max(0, i - 20), i), avg = back.length >= 10 ? sum(back, function (d) { return g[d].val; }) / back.length : null;
    const s = W.summary(m.rows), prev = {}; if (pd) m.raw.forEach(function (r) { if (r.d === pd) prev[r.s] = r.val; });
    const net = {}; live.forEach(function (r) { if (r.nn) net[r.under] = (net[r.under] || 0) + r.nn.n; });
    const hot = live.filter(function (r) { return r.vol > 0 && r.price >= 50 && r.value >= 5e7; }), iv = live.filter(function (r) { return !r.ivWeak && r.iv > 0 && r.sigma > 0 && r.days >= 14; });
    const side = function (l) { if (!l.length) return null; const f = l.slice().sort(function (x, y) { return y.n - x.n; }), o = function (r) { return { ma: r.s, rong_trieu: tr(r.n) }; }; return { mua_ty: ty(sum(l, function (r) { return r.b; })), ban_ty: ty(sum(l, function (r) { return r.x; })), rong_ty: ty(sum(l, function (r) { return r.n; })), mua_rong_nhieu_nhat: f.filter(function (r) { return r.n > 0; }).slice(0, n).map(o), ban_rong_nhieu_nhat: f.filter(function (r) { return r.n < 0; }).slice(-n).reverse().map(o) }; };
    let ps = null; try { ps = await futures(m.day, now); } catch (e) { miss.push('Phái sinh: ' + (e && e.user ? e.message : 'không tải được từ nguồn')); }
    if (ps) ps.out.thieu.forEach(function (x) { miss.push('Phái sinh: ' + x); });
    const out = { phien: m.day, trang_thai_phien: K.state(m.day, now), phien_truoc: pd || null,
      thi_truong: { khoi_luong: t.v, gtgd_ty: ty(t.val), so_phien_truoc: p ? { khoi_luong: p.v, gtgd_ty: ty(p.val), khoi_luong_thay_doi_pct: pc(t.v / p.v - 1), gtgd_thay_doi_pct: pc(t.val / p.val - 1) } : null, gtgd_tb_ty: ty(avg), so_phien_tinh_tb: avg == null ? undefined : back.length, gtgd_so_tb_pct: avg ? pc(t.val / avg - 1) : null,
        so_ma: t.up + t.down + t.flat + t.off, tang: t.up, giam: t.down, dung_gia: t.flat, khong_khop: t.off, trong_gia: s.itm, ngang_gia: s.atm, ngoai_gia: s.otm, gia_o_muc_10_dong: s.floor10, tang_giam_phien_truoc: p ? { tang: p.up, giam: p.down } : null },
      theo_co_so: W.byGroup(m.rows, 'under').filter(function (x) { return x.value > 0; }).slice(0, Math.max(n, 8)).map(function (x) { const l = live.filter(function (r) { return r.under === x.key; }), q = sum(l, function (r) { return prev[r.sym]; }), on = l.filter(function (r) { return r.vol > 0; }); return { co_so: x.key, gia_dong: x.S, thay_doi_pct: pc(x.underChg, 2), so_ma: x.n, gtgd_ty: ty(x.value), ty_trong_pct: pc(x.value / t.val), gtgd_so_phien_truoc_pct: q > 0 ? pc(x.value / q - 1) : null, cw_tang: on.filter(function (r) { return r.chg > 1e-9; }).length, cw_giam: on.filter(function (r) { return r.chg < -1e-9; }).length, khoi_ngoai_rong_trieu: net[x.key] == null ? null : tr(net[x.key]) }; }),
      theo_to_chuc_phat_hanh: W.byGroup(m.rows, 'issuer').filter(function (x) { return x.value > 0; }).slice(0, n).map(function (x) { return { ten: x.key, so_ma: x.n, gtgd_ty: ty(x.value), ty_trong_pct: pc(x.value / t.val) }; }),
      giao_dich_nhieu_nhat: W.sortRows(live.filter(function (r) { return r.value > 0; }), 'value', 'desc').slice(0, n).map(mini),
      tang_manh_nhat: W.sortRows(hot.filter(function (r) { return r.chg > 0; }), 'chg', 'desc').slice(0, n).map(mini), giam_manh_nhat: W.sortRows(hot.filter(function (r) { return r.chg < 0; }), 'chg', 'asc').slice(0, n).map(mini), dieu_kien_tang_giam: 'giá từ 50 đồng và khớp từ 50 triệu đồng',
      sap_dao_han: { trong: '14 ngày tới, theo ngày giao dịch cuối', so_ma: live.filter(function (r) { return r.tradeDays >= 0 && r.tradeDays <= 14; }).length, theo_ngay: W.expiries(live, 14).map(function (e) { return { ngay_gd_cuoi: e.date, so_phien_con: e.items[0].left, ma: e.items.map(function (r) { return r.sym + ' (' + (TEN[r.state] || 'chưa rõ') + ', ' + (r.price == null ? 'chưa có giá' : r.price + ' đồng') + ')'; }) }; }) },
      dinh_gia: { bien_dong_ngu_y_trung_vi_pct: pc(W.median(iv.map(function (r) { return r.iv; })), 0), gap_bien_dong_lich_su_lan: rnd(W.median(iv.map(function (r) { return r.iv / r.sigma; })), 2), so_ly_thuyet_trung_vi_pct: pc(s.diff) },
      khoi_ngoai: side(m.nn), tu_doanh: side(m.td), phai_sinh: ps ? ps.short : null };
    if (a.kem_bai_viet) out.bai_web_tu_soan = VST.cwBulletin.build({ session: K.sec(m.day), rows: m.rows, history: m.days.map(function (d) { return { day: K.sec(d) / 86400, value: g[d].val, vol: g[d].v }; }), ps: ps ? ps.raw : null }, { now: now }).text;
    return Object.assign(out, { don_vi: 'giá: đồng; gtgd_ty, mua, bán, ròng: tỷ đồng; _trieu: triệu đồng', thieu: miss, luu_y: late(m.day, now, ['Tổng khối lượng, giá trị, số mã tăng giảm đếm trên mọi chứng quyền có giá trong phiên, chỉ khớp lệnh.', 'Tự doanh chứng quyền chủ yếu là tổ chức phát hành tạo lập thị trường, không phải nhận định về cổ phiếu cơ sở.', NOTE[2]]) }, src(m));
  }

  // ---------- 3. Phái sinh VN30 ----------
  async function futures(ngay, now) {
    const p = await prices('FU', ngay, 45, now), day = p.day, miss = [], from = addDays(day, -45);
    const got = await Promise.all([flow('foreigns', 'FU', 'gte:' + from + '~tradingDate:lte:' + day, p.ttl, miss, 'Khối ngoại phái sinh'), flow('proprietary_trading', 'FU', 'gte:' + from + '~date:lte:' + day, p.ttl, miss, 'Tự doanh phái sinh'),
      K.bars('VN30', addDays(day, -300), now).catch(function () { return []; }), K.bars('VN30F1M', addDays(day, -300), now).catch(function () { return []; })]);
    // Trong phiên bảng derivative_prices chậm nến dchart vài phút (29/12/2026 đo được 2,4 điểm) còn VN30 lấy từ dchart: giá, khối lượng hợp đồng cũng lấy dchart cho cùng thời điểm.
    if (running(day, now)) {
      const today = p.rows.filter(function (r) { return r.d === day && r.alias; }), live = await K.pool(today, 4, function (r) { return r.alias === 'VN30F1M' ? got[3] : K.bars(r.alias, addDays(day, -10), now); }), old = [];
      today.forEach(function (r, i) {
        const l = live[i] instanceof Error ? [] : live[i], b = l[l.length - 1]; if (!b || K.dayOf(b.time) !== day || !(b.close > 0)) { old.push(r.alias); return; }
        const ref = r.c - r.chg; r.c = b.close; r.v = Math.max(r.v, b.volume || 0); r.chg = r.c - ref; r.pct = ref ? (r.c / ref - 1) * 100 : null;
      });
      if (old.length) miss.push('Giá mới nhất trong phiên của ' + old.join(', ') + ': dùng bảng giá chậm vài phút, chênh lệch với VN30 có thể lệch vài điểm');
    }
    const cut = function (l) { return l.filter(function (b) { return K.dayOf(b.time) <= day; }); }, ix = cut(got[2]), f1 = cut(got[3]), spot = {}; ix.forEach(function (b) { spot[K.dayOf(b.time)] = b.close; });
    const key = function (s, d) { return s + '|' + d; }, at = {}, nn = {}, td = {}; p.rows.forEach(function (r) { at[key(r.s, r.d)] = r; }); got[0].forEach(function (r) { nn[key(r.s, r.d)] = r; }); got[1].forEach(function (r) { td[key(r.s, r.d)] = r; });
    const S = spot[day] || null, i = p.days.indexOf(day), pd = p.days[i - 1], S0 = spot[pd] || null; if (!S) miss.push('Chỉ số VN30 phiên ' + day + ': chưa có nên không tính được chênh lệch');
    // Khối lượng mở phiên đang chạy chưa công bố: lấy phiên gần nhất có số, kèm ngày.
    const oiOf = function (s) { const l = p.rows.filter(function (r) { return r.s === s && r.oi > 0; }), a = l[l.length - 1], b = l[l.length - 2]; return a ? { v: a.oi, d: a.d, chg: b ? a.oi - b.oi : null } : null; };
    const list = F.contracts(Date.parse(day + 'T05:00:00Z')), near = at[key(list[0].code, day)], near0 = pd ? at[key(list[0].code, pd)] : null;
    const table = list.map(function (c, k) {
      const r = at[key(c.code, day)], r0 = pd ? at[key(c.code, pd)] : null, o = oiOf(c.code), x = nn[key(c.code, day)], y = td[key(c.code, day)], days = Math.max(0, W.daysTo(c.last, p.at)), fair = S ? F.fairValue(S, CFG.futuresRate, CFG.dividend, days) : null;
      if (!r) miss.push(c.name + ' (' + c.code + '): nguồn chưa có giá phiên ' + day);
      return { hop_dong: c.name, ma: c.code, ma_lien_tuc: c.alias, gia: r ? r.c : null, thay_doi_diem: r ? rnd(r.chg, 1) : null, thay_doi_pct: r ? rnd(r.pct, 2) : null, khoi_luong: r ? r.v : null, gtgd_ty: r ? K.ty(r.val, 0) : null, thoa_thuan_hop_dong: r ? r.pt : null,
        khoi_luong_mo: o ? o.v : null, khoi_luong_mo_ngay: o ? o.d : null, khoi_luong_mo_thay_doi: o ? o.chg : null, chenh_voi_vn30: r && S ? rnd(r.c - S, 1) : null, chenh_voi_vn30_pct: r && S ? pc((r.c - S) / S, 2) : null, chenh_phien_truoc: r0 && S0 ? rnd(r0.c - S0, 1) : null,
        chenh_voi_thang_gan: k && r && near ? rnd(r.c - near.c, 1) : null, gia_hop_ly: rnd(fair, 1), so_gia_hop_ly: r && fair ? rnd(r.c - fair, 1) : null, ngay_gd_cuoi: c.last, so_phien_con: left(c.last, p.at),
        khoi_ngoai: x ? { mua: x.bv, ban: x.sv, rong: x.nv } : null, tu_doanh: y ? { mua: y.bv, ban: y.sv, rong: y.nv } : null };
    });
    const oi1 = table[0].khoi_luong_mo_ngay; if (!oi1) miss.push('Khối lượng mở: nguồn chưa có'); else if (oi1 < day) miss.push('Khối lượng mở phiên ' + day + ': sở công bố sau giờ đóng cửa, số đang ghi là cuối phiên ' + oi1);
    const daily = F.basisSeries(f1, ix, true), b = daily.length && K.dayOf(daily[daily.length - 1].time) === day ? F.basisStats(daily, 120) : null; if (!b) miss.push('So chênh lệch với quá khứ: thiếu nến VN30F1M hoặc VN30');
    const hist = p.rows.filter(function (r) { return r.alias === 'VN30F1M'; }).map(function (r) { const x = nn[key(r.s, r.d)], y = td[key(r.s, r.d)]; return { ngay: r.d, ma: r.s, gia: r.c, vn30: spot[r.d] || null, chenh: spot[r.d] ? rnd(r.c - spot[r.d], 1) : null, khoi_luong: r.v, khoi_luong_mo: r.oi > 0 ? r.oi : null, khoi_ngoai_rong: x ? x.nv : null, tu_doanh_rong: y ? y.nv : null }; });
    const out = { phien: day, trang_thai_phien: K.state(day, now), vn30: S ? { diem: rnd(S), thay_doi_diem: S0 ? rnd(S - S0) : null, thay_doi_pct: S0 ? pc(S / S0 - 1, 2) : null } : null, hop_dong: table,
      tong_khoi_luong_mo: table.every(function (c) { return c.khoi_luong_mo != null && c.khoi_luong_mo_ngay === oi1; }) ? sum(table, function (c) { return c.khoi_luong_mo; }) : null,
      chenh_lech_thang_gan: near && S ? { hien_tai: rnd(near.c - S, 1), phien_truoc: near0 && S0 ? rnd(near0.c - S0, 1) : null, nhan_xet: F.describeBasis(near.c - S, S), so_120_phien: b ? { trung_binh: rnd(b.mean, 1), thap_nhat: rnd(b.min, 1), cao_nhat: rnd(b.max, 1), do_lech_chuan_so_trung_binh: rnd(b.z, 1), phan_tram_phien_duong: pc(b.positive, 0), so_phien: b.n } : null } : null,
      thieu: miss };
    const c = table[0];
    return { out: out, hist: hist, raw: { name: c.hop_dong, bars: f1, index: ix, sessions: c.so_phien_con, oi: oi1 === day ? c.khoi_luong_mo : null, oiPrev: oi1 === day && c.khoi_luong_mo_thay_doi != null ? c.khoi_luong_mo - c.khoi_luong_mo_thay_doi : null, foreign: c.khoi_ngoai ? c.khoi_ngoai.rong : 0 },
      short: { phien: day, vn30: out.vn30, thang_gan: c, tong_khoi_luong_mo: out.tong_khoi_luong_mo, ky_han_khac: table.slice(1).map(function (x) { return { hop_dong: x.hop_dong, gia: x.gia, khoi_luong: x.khoi_luong, khoi_luong_mo: x.khoi_luong_mo, chenh_voi_vn30: x.chenh_voi_vn30, chenh_voi_thang_gan: x.chenh_voi_thang_gan }; }), chi_tiet: 'công cụ phai_sinh' } };
  }
  async function derivative(a, now) {
    const n = K.count(a.so_phien, 10, 25), r = await futures(a.ngay, now);
    return Object.assign({}, r.out, { thang_gan_tung_phien: r.hist.slice(-n).reverse(), don_vi: 'giá, chênh lệch: điểm; khối lượng, khối lượng mở, khối ngoại, tự doanh: hợp đồng',
      luu_y: (running(r.out.phien, now) ? ['Trong phiên: giá, khối lượng khớp là số mới nhất; giá trị giao dịch, thỏa thuận, khối ngoại của nguồn chậm vài phút.'] : []).concat(['Chênh lệch = giá hợp đồng trừ chỉ số VN30, dương là hợp đồng cao hơn.', 'Giá hợp lý theo chi phí vốn, lãi suất ' + rnd(CFG.futuresRate * 100, 1) + '%, cổ tức ' + rnd(CFG.dividend * 100, 1) + '% mỗi năm như trang web.', 'thang_gan_tung_phien đổi sang hợp đồng tháng mới sau ngày đáo hạn (xem ma), khối lượng mở hai mã khác nhau không trừ cho nhau.', 'Nến VN30F1M, VN30F2M và chỉ báo kỹ thuật: dùng doc_nen, chi_bao_ky_thuat.']), nguon: K.SOURCE });
  }

  Object.assign(K, { cwMarket: market, cwRow: row, cwLate: late, cwNote: NOTE, cwSrc: src });
  const ngay = str('Phiên cần xem, dạng 2026-12-28. Bỏ trống: phiên gần nhất, trong giờ giao dịch là số tạm tính');
  const cond = {}; Object.keys(W.FILTERS).forEach(function (k) { const f = W.FILTERS[k]; cond[k] = { type: 'number', description: f.label + (f.unit ? ' (' + f.unit + ')' : '') }; });
  M.add([
    { name: 'chung_quyen', title: 'Tra và lọc chứng quyền', run: warrants,
      description: 'Chứng quyền (CW) đang giao dịch ở Việt Nam. Có ma: chi tiết từng mã (cổ phiếu cơ sở, tổ chức phát hành, giá, khối lượng, giá thực hiện, tỷ lệ, điểm hòa vốn, trong hay ngoài giá, đắt hay rẻ, đòn bẩy, ngày đáo hạn, số phiên còn lại, nhận xét, mã tương tự). Không có ma: lọc và xếp hạng cả thị trường theo cổ phiếu cơ sở, mẫu lọc hoặc điều kiện riêng.',
      inputSchema: K.obj({ ma: str('Một hoặc nhiều mã chứng quyền, cách nhau dấu phẩy, ví dụ CHPG2640, CVIC2619 (tối đa 20)'), co_so: str('Mã cổ phiếu cơ sở, ví dụ HPG'), to_chuc: str('Tổ chức phát hành, ví dụ SSI, KIS, VND, ACBS'), trang_thai: { type: 'string', enum: Object.keys(STATE), description: 'Giá cổ phiếu so với giá thực hiện; ngang giá là lệch trong 2%' },
        mau_loc: { type: 'string', enum: W.PRESETS.map(function (p) { return p.id; }), description: 'Mẫu lọc của web: ' + W.PRESETS.map(function (p) { return p.id + ' = ' + p.label + (p.hint ? ' (' + p.hint + ')' : ''); }).join('; ') },
        dieu_kien: { type: 'object', additionalProperties: false, properties: cond, description: 'Điều kiện riêng, phải đạt tất cả, thêm vào mẫu lọc nếu có' }, sap_xep: { type: 'string', enum: Object.keys(SORT), description: 'Thứ tự: ' + Object.keys(SORT).map(function (k) { return k + ' = ' + SORT[k][2]; }).join('; ') + '. Mặc định gtgd' }, so_dong: { type: 'integer', minimum: 1, maximum: 60, description: 'Số mã trả về, mặc định 15' }, ngay: ngay }) },
    { name: 'ban_tin_cw', title: 'Bộ số bản tin chứng quyền và phái sinh', run: bulletin,
      description: 'Bộ số một phiên để viết bản tin chứng quyền (CW): tổng khối lượng và giá trị so với phiên trước và trung bình 20 phiên, số mã tăng giảm, dòng tiền tập trung theo cổ phiếu cơ sở và tổ chức phát hành, mã giao dịch nhiều nhất, tăng giảm mạnh nhất, mã sắp đáo hạn, mặt bằng định giá, khối ngoại, tự doanh, kèm tóm tắt hợp đồng tương lai VN30.',
      inputSchema: K.obj({ ngay: ngay, so_ma: { type: 'integer', minimum: 1, maximum: 20, description: 'Số mã trong mỗi danh sách, mặc định 5' }, kem_bai_viet: { type: 'boolean', description: 'true: kèm bản tin web tự soạn theo quy tắc cố định để tham khảo' } }) },
    { name: 'phai_sinh', title: 'Hợp đồng tương lai VN30', run: derivative,
      description: 'Bốn hợp đồng tương lai VN30 đang giao dịch: giá, khối lượng, khối lượng mở (có ngày) và thay đổi, chênh lệch với VN30, chênh lệch giữa các kỳ hạn, giá hợp lý, ngày giao dịch cuối, số phiên còn lại, khối ngoại, tự doanh; chênh lệch tháng gần so với 120 phiên và bảng từng phiên gần đây.',
      inputSchema: K.obj({ ngay: ngay, so_phien: { type: 'integer', minimum: 1, maximum: 25, description: 'Số phiên gần nhất của hợp đồng tháng gần, mặc định 10' } }) },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
