// Kiểm thử ba công cụ chứng quyền, phái sinh (supabase/functions/vst-mcp/cw.js) với nguồn giả: node tests/mcp-cw.test.js
// Phép tính so với chính js/warrants.js, js/futures.js. In một kết quả mẫu: node tests/mcp-cw.test.js <tên công cụ> '<tham số JSON>'
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..'); globalThis.window = globalThis;
Array.from(fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-mcp/all.js'), 'utf8').matchAll(/^import '(\.[^']+\.js)';/gm)).forEach((m) => require(path.join(ROOT, 'supabase/functions/vst-mcp', m[1])));
const M = VST.mcp, W = VST.warrants, F = VST.futures, DAY = 86400000, EVE = Date.parse('2026-12-28T10:00:00Z'), IN = Date.parse('2026-12-29T03:00:00Z');
const ok = (x, m) => { if (!x) throw new Error(m || 'sai'); }, eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }, near = (a, b, e, m) => ok(a != null && Math.abs(a - b) <= e, (m || '') + ' ' + a + ' khác ' + b);
const rejects = async (p, re) => { try { await p; } catch (e) { if (!e.user || !re.test(e.message)) throw new Error('lỗi khác: ' + e.message); return; } throw new Error('đáng ra phải lỗi'); };
let pass = 0, failn = 0, clock = EVE; const jobs = [], test = (n, f) => jobs.push([n, f]), calls = [], net = { terms: true, bulk: true };

// ---------- Nguồn giả: 3 cổ phiếu × 9 CW, 4 hợp đồng ----------
const iso = (t) => new Date(t).toISOString().slice(0, 10), DATES = []; for (let t = Date.parse('2026-01-05'); t <= Date.parse('2026-12-29'); t += DAY) if (new Date(t).getUTCDay() % 6) DATES.push(iso(t));
const seedOf = (s) => Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), walk = {};
function series(s, p, step) { if (walk[s]) return walk[s]; let x = seedOf(s); const r = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); return (walk[s] = DATES.map((d) => { p = p * (1 + (r() - 0.497) * step); return { d: d, c: +p.toFixed(2), v: 1e6 + Math.round(r() * 1e6) }; })); }
const PX = { HPG: 26, VIC: 140, FPT: 95 }; Object.keys(PX).forEach((s) => series(s, PX[s], 0.03)); series('VN30', 1700, 0.015);
const TERMS = []; Object.keys(PX).forEach((u, i) => { const S = walk[u][walk[u].length - 2].c * 1000; for (let k = 0; k < 9; k++) TERMS.push({ code: 'C' + u + (2601 + k), cwType: 'C', issuer: ['KISVN', 'VPBS', 'SSI', 'KAI'][k % 4], exercisePrice: Math.round(S * (0.8 + k * 0.05)), exerciseRatio: (2 + i * 2) + '.0000:1', expiryDate: k === 8 ? '2027-01-08' : '2027-0' + (3 + (k % 5)) + '-15', lastTradingDate: k === 8 ? '2027-01-06' : '2027-0' + (3 + (k % 5)) + '-11', firstTradingDate: '2026-06-01', underlyingAsset: u }); });
TERMS.push(Object.assign({}, TERMS[0], { code: 'CHPG2699', firstTradingDate: '2027-01-10' })); // chưa giao dịch
const NOTERM = 'CVIC2688';
const cwRow = (c, u, d) => { const i = DATES.indexOf(d), U = walk[u], t = TERMS.find((x) => x.code === c) || TERMS[0], f = (j) => { const b = W.bs({ S: U[j].c * 1000, K: t.exercisePrice, T: Math.max(0.01, (Date.parse(t.expiryDate) - Date.parse(DATES[j])) / DAY / 365), r: 0.045, sigma: 0.45 }).price / parseFloat(t.exerciseRatio); return Math.max(10, Math.round(b / 10) * 10) / 1000; }; const p = f(i), q = f(i - 1), off = (seedOf(c) + i) % 5 === 0, v = off ? 0 : 1000 * (1 + (seedOf(c + d) % 900)); return { code: c, date: d, close: off ? q : p, change: off ? 0 : +(p - q).toFixed(3), pctChange: off ? 0 : (p / q - 1) * 100, openInterest: 0, nmVolume: v, nmValue: v * p * 1000 * 0.99, ptVolume: 0, ptValue: 0 }; };
const FU = [['41I1H1000', 'VN30F1M', 0, 36000], ['41I1H2000', 'VN30F2M', 1.5, 500], ['41I1H3000', 'VN30F1Q', 3, 440], ['41I1H6000', 'VN30F2Q', -2, 290]];
const fuRow = (x, d) => { const i = DATES.indexOf(d), s = walk.VN30, c = +(s[i].c + x[2] - 3).toFixed(1), q = +(s[i - 1].c + x[2] - 3).toFixed(1); return { code: x[0], deriCode: x[1], date: d, close: c, change: +(c - q).toFixed(1), pctChange: (c / q - 1) * 100, openInterest: d === '2026-12-29' ? 0 : x[3] + i, nmVolume: 200000 / (x[2] ? 1000 : 1), nmValue: 3e13, ptVolume: 0, ptValue: 0 }; };
const res = (rows) => ({ ok: true, json: async () => ({ data: rows, totalPages: 1 }) });
globalThis.fetch = async (u, o) => {
  u = decodeURIComponent(String(u)); calls.push(u); const today = iso(clock + 7 * 3600000), g = (re) => (re.exec(u) || [])[1];
  if (u.includes('dchart')) { const s = g(/symbol=(\w+)/), k = s === 'VN30F1M' ? -3 + (net.live || 0) : 0, l = (walk[s === 'VN30F1M' ? 'VN30' : s] || []).filter((b) => b.d <= today && Date.parse(b.d) / 1000 >= +g(/from=(\d+)/)).map((b) => b.c + k), t = DATES.filter((d) => d <= today).slice(-l.length); return { ok: true, json: async () => ({ s: 'ok', t: t.map((d) => Date.parse(d) / 1000), o: l, h: l, l: l, c: l, v: l.map(() => 1e5) }) }; }
  const lo = g(/ate:gte:([\d-]{10})/) || g(/ate:([\d-]{10})/), hi = g(/ate:lte:([\d-]{10})/) || g(/ate:([\d-]{10})/) || today, days = DATES.filter((d) => d >= lo && d <= hi && d <= today), type = g(/[=~]type:(\w+)/);
  if (u.includes('/derivatives')) { if (!net.terms) throw new Error('mạng'); return res(TERMS.filter((t) => t.lastTradingDate >= lo)); }
  if (u.includes('/derivative_prices')) return res(type === 'FU' ? days.flatMap((d) => FU.map((x) => fuRow(x, d)).concat({ code: '41BAH3000', deriCode: 'GB10F1Q', date: d, close: 104, nmVolume: 5 })) : days.flatMap((d) => TERMS.slice(0, -1).map((t) => cwRow(t.code, t.underlyingAsset, d)).concat(d >= '2026-12-28' ? cwRow(NOTERM, 'VIC', d) : [])));
  if (u.includes('/foreigns')) { ok(type, 'phải lọc type'); return res(type === 'FU' ? days.flatMap((d) => FU.map((x) => ({ code: x[0], tradingDate: d, buyVol: 5885, sellVol: 6802, netVol: -917, buyVal: 9e11, sellVal: 1e12, netVal: -1e11 }))) : TERMS.slice(0, 3).map((t, i) => ({ code: t.code, tradingDate: days[0], buyVol: 1, sellVol: 2, netVol: -1, buyVal: 2e8, sellVal: 1e8 * i, netVal: 2e8 - 1e8 * i }))); }
  if (u.includes('/proprietary_trading')) return res(type === 'FU' ? [] : TERMS.slice(0, 4).map((t) => ({ code: t.code, date: days[0], buyingVol: 1, sellingVol: 1, netVol: 0, buyingVal: 1e8, sellingVal: 3e8, netVal: -2e8 })));
  if (u.includes('/stock_prices')) { if (!net.bulk) throw new Error('mạng'); return res(g(/code:([A-Z0-9,]+)/).split(',').flatMap((s) => walk[s].filter((b) => b.d >= lo && b.d <= hi && b.d <= today).map((b) => ({ code: s, date: b.d, adClose: b.c, close: b.c })))); }
  return res([]);
};
const call = (n, a, t) => { clock = t || EVE; return M.call(n, a || {}, clock); }, clean = (r) => ok(!/undefined|NaN|Infinity/.test(JSON.stringify(r)), 'có số hỏng');

test('tra một mã: đúng bằng js/warrants.js, tên phát hành quy về tên của web', async () => {
  const r = await call('chung_quyen', { ma: 'chpg2604, CVIC2601' }), x = r.chung_quyen[0], t = TERMS.find((y) => y.code === 'CHPG2604'), b = cwRow('CHPG2604', 'HPG', '2026-12-28'), U = walk.HPG.filter((y) => y.d <= '2026-12-28' && y.d >= iso(Date.parse('2026-12-28') - 130 * DAY)).map((y) => y.c), S = Math.round(U[U.length - 1] * 1000);
  const w = W.analyze({ sym: 'CHPG2604', strike: t.exercisePrice, ratio: 2, maturity: t.expiryDate, last: t.lastTradingDate, type: 'C' }, { price: Math.round(b.close * 1000), S: S, sigma: W.histVol(U, 60), r: 0.045, now: EVE });
  eq([r.phien, x.ma, x.co_so, x.to_chuc_phat_hanh, x.gia_dong, x.khoi_luong, x.gia_co_so_dong, x.gia_thuc_hien_dong, x.ty_le], ['2026-12-28', 'CHPG2604', 'HPG', 'KAFI', Math.round(b.close * 1000), b.nmVolume, S, t.exercisePrice, '2:1']);
  eq([x.hoa_von_dong, x.gia_ly_thuyet_dong, x.so_ngay_toi_dao_han], [Math.round(w.breakeven), Math.round(w.theo), w.days]); near(x.can_tang_de_hoa_von_pct, w.toBreakeven * 100, 0.06); near(x.so_ly_thuyet_pct, w.diff * 100, 0.06);
  eq(r.chung_quyen[1].to_chuc_phat_hanh, 'KIS'); ok(x.nhan_xet.length && x.nam_phien_gan_nhat.length === 5 && x.ma_tuong_tu.length); eq(x.nam_phien_gan_nhat[4].ngay, '2026-12-28'); clean(r);
});
test('mã chưa có điều khoản, mã lạ, mã chưa giao dịch: vào thieu, không tự điền', async () => {
  const r = await call('chung_quyen', { ma: [NOTERM, 'CHPG2699', 'CABC9999'] }); eq(r.chung_quyen.map((x) => x.ma), [NOTERM]); ok(!('hoa_von_dong' in r.chung_quyen[0])); eq(r.thieu.length, 3); ok(/chưa có giá thực hiện/.test(r.thieu[0]) && /không có trong danh sách/.test(r.thieu[1]));
  ok((await call('chung_quyen', {})).thieu.some((x) => /Chưa có giá thực hiện.*CVIC2688/.test(x)));
});
test('lọc và xếp hạng: cùng kết quả W.filter, thứ tự đúng', async () => {
  const r = await call('chung_quyen', { co_so: 'hpg', sap_xep: 're_cung_co_so', so_dong: 60 }); ok(r.chung_quyen.length === 9 && r.chung_quyen.every((x) => x.co_so === 'HPG')); eq(r.co_so.so_chung_quyen, 9); const p = r.chung_quyen.map((x) => x.so_ma_cung_co_so_pct).filter((x) => x != null); ok(p.length >= 5 && p.every((x, i) => !i || x >= p[i - 1]));
  for (const f of W.PRESETS) { const k = await call('chung_quyen', { mau_loc: f.id, so_dong: 60 }); ok(k.chung_quyen.length <= k.so_ma_dat && k.dieu_kien.length >= Object.keys(f.f).length, f.id); if (f.f.daysMin) ok(k.chung_quyen.every((x) => x.so_ngay_toi_dao_han >= f.f.daysMin)); }
  const c = await call('chung_quyen', { dieu_kien: { daysMax: 30 }, trang_thai: 'ngoai_gia' }); ok(c.chung_quyen.every((x) => x.so_ngay_toi_dao_han <= 30 && x.trang_thai === 'ngoài giá')); const i = await call('chung_quyen', { to_chuc: 'kisvn' }); ok(i.chung_quyen.length && i.chung_quyen.every((x) => x.to_chuc_phat_hanh === 'KIS')); clean(r);
  await rejects(call('chung_quyen', { ma: 'HPG' }), /dùng co_so/); await rejects(call('chung_quyen', { co_so: 'ACB' }), /Các mã cơ sở: FPT, HPG, VIC/); await rejects(call('chung_quyen', { mau_loc: 'x' }), /Các mẫu lọc/); await rejects(call('chung_quyen', { dieu_kien: { abc: 1 } }), /Các điều kiện/); await rejects(call('chung_quyen', { sap_xep: 'x' }), /một trong/); await rejects(call('chung_quyen', { to_chuc: 'ABC' }), /Đang có/);
});
test('bộ số bản tin: tổng cộng từ mọi mã, so phiên trước, nhóm, sắp đáo hạn, bài web', async () => {
  const r = await call('ban_tin_cw', { kem_bai_viet: true }), l = TERMS.slice(0, -1).map((t) => cwRow(t.code, t.underlyingAsset, '2026-12-28')).concat(cwRow(NOTERM, 'VIC', '2026-12-28')), q = TERMS.slice(0, -1).map((t) => cwRow(t.code, t.underlyingAsset, '2026-12-25')), s = (a, k) => a.reduce((o, x) => o + x[k], 0), m = r.thi_truong;
  eq([r.phien, r.phien_truoc, m.khoi_luong, m.so_phien_truoc.khoi_luong, m.so_ma], ['2026-12-28', '2026-12-25', s(l, 'nmVolume'), s(q, 'nmVolume'), l.length]); near(m.gtgd_ty, s(l, 'nmValue') / 1e9, 0.006); near(m.so_phien_truoc.gtgd_thay_doi_pct, (s(l, 'nmValue') / s(q, 'nmValue') - 1) * 100, 0.06); eq(m.tang + m.giam + m.dung_gia + m.khong_khop, m.so_ma); eq(m.so_phien_tinh_tb, 20);
  eq(r.theo_co_so.length, 3); ok(r.theo_co_so.reduce((o, x) => o + x.ty_trong_pct, 0) <= 100.2); ok(r.tang_manh_nhat.every((x) => x.thay_doi_pct > 0 && x.gtgd_trieu >= 50) && r.giam_manh_nhat.every((x) => x.thay_doi_pct < 0)); eq([r.sap_dao_han.so_ma, r.sap_dao_han.theo_ngay[0].ngay_gd_cuoi, r.sap_dao_han.theo_ngay[0].ma.length], [3, '2027-01-06', 3]);
  eq([r.khoi_ngoai.mua_ty, r.khoi_ngoai.ban_ty, r.khoi_ngoai.rong_ty, r.tu_doanh.rong_ty], [0.6, 0.3, 0.3, -0.8]); eq(r.phai_sinh.thang_gan.ma, '41I1H1000'); ok(/^CW: /.test(r.bai_web_tu_soan) && /PS: /.test(r.bai_web_tu_soan) && /Khối lượng mở/.test(r.bai_web_tu_soan)); ok(!('bai_web_tu_soan' in (await call('ban_tin_cw', {})))); clean(r);
});
test('phái sinh: chênh lệch, kỳ hạn, khối lượng mở có ngày, khối ngoại', async () => {
  const r = await call('phai_sinh', {}), h = r.hop_dong, S = walk.VN30.find((b) => b.d === '2026-12-28').c, i = DATES.indexOf('2026-12-28');
  eq(h.map((x) => x.ma), F.contracts(EVE).map((c) => c.code)); eq(h.map((x) => x.khoi_luong_mo), FU.map((x) => x[3] + i)); eq(h.map((x) => x.khoi_luong_mo_ngay + x.khoi_luong_mo_thay_doi), Array(4).fill('2026-12-281')); near(h[0].chenh_voi_vn30, -3, 0.11); near(h[1].chenh_voi_thang_gan, 1.5, 0.11); near(h[0].gia_hop_ly, F.fairValue(S, 0.045, 0.015, W.daysTo(h[0].ngay_gd_cuoi, EVE)), 0.06);
  eq(h[0].khoi_ngoai, { mua: 5885, ban: 6802, rong: -917 }); eq(r.chenh_lech_thang_gan.so_120_phien.so_phien, 120); eq(r.thang_gan_tung_phien.length, 10); eq(r.thang_gan_tung_phien[0].ngay, '2026-12-28'); ok(r.thieu.some((x) => /Tự doanh phái sinh/.test(x))); eq(r.tong_khoi_luong_mo, FU.reduce((o, x) => o + x[3] + i, 0)); clean(r);
});
test('trong phiên: khối lượng mở 0 là chưa có, dùng số phiên trước và nói rõ; số tạm tính', async () => {
  const r = await call('phai_sinh', {}, IN); eq([r.phien, r.trang_thai_phien, r.hop_dong[0].khoi_luong_mo_ngay, r.thang_gan_tung_phien[0].khoi_luong_mo], ['2026-12-29', 'đang trong phiên, số tạm tính', '2026-12-28', null]); ok(r.hop_dong[0].khoi_luong_mo > 0 && r.thieu.some((x) => /công bố sau giờ đóng cửa/.test(x)));
  const b = await call('ban_tin_cw', { ngay: '2026-12-28' }, IN); eq([b.phien, b.trang_thai_phien, b.phai_sinh.thang_gan.khoi_luong_mo_ngay], ['2026-12-28', 'đã chốt phiên', '2026-12-28']); await rejects(call('ban_tin_cw', { ngay: '2026-12-27' }, IN), /không có phiên/); await rejects(call('phai_sinh', { ngay: '2027-01-05' }, IN), /chưa tới/); await rejects(call('phai_sinh', { ngay: 'hôm qua' }, IN), /dạng 2026-12-28/);
});
test('trong phiên: giá hợp đồng lấy nến mới nhất cho cùng thời điểm với VN30; thiếu thì nói rõ', async () => {
  const S = walk.VN30.find((b) => b.d === '2026-12-29').c, fu = fuRow(FU[0], '2026-12-29'), keep = fu.close, real = Date.now; net.live = 4.4; Date.now = () => real() + 2 * 3600000; // bỏ qua bản giữ trong bộ nhớ
  const r = await call('phai_sinh', {}, IN + 5 * 60000), h = r.hop_dong; near(h[0].gia, S + 1.4, 0.06); near(h[0].chenh_voi_vn30, 1.4, 0.06); near(r.chenh_lech_thang_gan.hien_tai, 1.4, 0.06); near(h[0].thay_doi_diem, h[0].gia - (keep - fu.change), 0.11); eq(r.thang_gan_tung_phien[0].chenh, h[0].chenh_voi_vn30);
  near(h[1].gia, fuRow(FU[1], '2026-12-29').close, 0.06); ok(r.thieu.some((x) => /VN30F2M, VN30F1Q, VN30F2Q: dùng bảng giá chậm/.test(x))); ok(/số mới nhất/.test(r.luu_y[0]) && /chậm bảng điện/.test((await call('chung_quyen', {}, IN + 5 * 60000)).luu_y[0])); net.live = 0;
  ok(!(await call('phai_sinh', {})).luu_y.some((x) => /Trong phiên/.test(x))); clean(r);
});
test('số phiên còn lại: sau giờ đóng cửa không tính hôm nay nữa', async () => {
  const a = (await call('phai_sinh', { ngay: '2026-12-28' }, EVE)).hop_dong[0], b = (await call('phai_sinh', {}, IN)).hop_dong[0]; eq(a.so_phien_con, F.sessionsLeft(a.ngay_gd_cuoi, EVE) - 1); eq(b.so_phien_con, F.sessionsLeft(b.ngay_gd_cuoi, IN));
});
test('chọn theo nhận định, kịch bản: đúng bằng js/warrants.js', async () => {
  const P = (a) => call('chung_quyen_phan_tich', a), r = await P({ xem: 'theo_nhan_dinh', co_so: 'HPG', thay_doi_pct: 12, so_ngay: 20 }), x = r.chung_quyen[0]; ok(r.so_ma_dat && r.chung_quyen.every((o, i) => !i || o.lai_neu_dung_pct <= r.chung_quyen[i - 1].lai_neu_dung_pct)); ok(x.von_thanh_trieu && x.neu_nguoc_5pct_pct <= x.lai_neu_dung_pct); clean(r);
  const k = await P({ xem: 'kich_ban', ma: x.ma, thay_doi_pct: 12, so_ngay: 20 }); near(k.neu.lai_lo_pct, x.lai_neu_dung_pct, 0.6); near(k.neu.gia_cw_uoc_dong, x.gia_uoc_dong, 1.1); eq(k.theo_gia_va_thoi_gian.length, 8); clean(k);
  await rejects(P({ xem: 'theo_nhan_dinh' }), /cần co_so/); await rejects(P({ xem: 'theo_nhan_dinh', co_so: 'ACB' }), /Các mã cơ sở/); await rejects(P({ xem: 'kich_ban', ma: 'HPG' }), /chứng quyền/);
});
test('phái sinh: thói quen, ngày đáo hạn, lãi lỗ, số hợp đồng, phòng hộ', async () => {
  const P = (a) => call('chung_quyen_phan_tich', a), r = await P({ xem: 'thoi_quen' }); ok(r.trong_phien.dieu_kien.length > 5 && r.qua_dem && r.ca_ngay, JSON.stringify(r).slice(0, 300)); eq(r.den_ngay, '2026-12-28'); clean(r); const e = await P({ xem: 'dao_han' }); ok(e.so_ky >= 3 && e.tung_ky[0].ngay === '2026-12-17' && e.chenh_lech_theo_so_phien_con.length > 5); clean(e);
  const t = F.trade({ side: 'short', entry: 1800, exit: 1790, qty: 2, mult: 100000, margin: 0.2, fee: 20000, taxRate: 0.001, call: 0.8 }), q = await P({ xem: 'lai_lo', chieu: 'ban', gia_vao: 1800, gia_ra: 1790, so_hop_dong: 2 }); near(q.lai_lo_sau_phi_trieu, t.net / 1e6, 0.06); eq(q.neu_di_them.length, 8); clean(q);
  const s = await P({ xem: 'so_hop_dong', gia_vao: 1800, gia_cat_lo: 1790, von_trieu: 500 }); eq(s.toi_da_hop_dong, F.sizing({ capital: 5e8, price: 1800, margin: 0.2, use: 0.7, risk: 0.02, stop: 1790, mult: 100000, fee: 20000 }).n); const h = await P({ xem: 'phong_ho', danh_muc_trieu: 1000 }); eq(h.viec, 'bán'); ok(h.so_hop_dong > 0); clean(h); await rejects(P({ xem: 'phong_ho' }), /danh_muc_trieu/); await rejects(P({ xem: 'so_hop_dong' }), /gia_cat_lo/);
});
test('gọn: mỗi câu trả lời dưới 40 KB, cả thị trường không quá 14 lượt gọi nguồn', async () => {
  for (const [n, a] of [['chung_quyen', { so_dong: 60 }], ['ban_tin_cw', { so_ma: 20, kem_bai_viet: true }], ['phai_sinh', { so_phien: 25 }]]) { const k = JSON.stringify(await call(n, a)).length; ok(k < 40000, n + ' ' + k); }
  const c = calls.length; await call('ban_tin_cw', {}, Date.parse('2026-12-24T10:00:00Z')); ok(calls.length - c <= 14, String(calls.length - c));
});
test('nguồn điều khoản hỏng: dùng bảng chép sẵn và nói rõ ngày; giá cơ sở hỏng thì lấy từng mã', async () => {
  net.terms = false; net.bulk = false; const T = Date.parse('2026-12-23T10:00:00Z'), r = await call('chung_quyen', { co_so: 'HPG' }, T + 2 * 3600000 + 1); net.terms = net.bulk = true;
  ok(r.thieu.some((x) => /bảng chép sẵn của web ngày 2026-12-22/.test(x))); ok(/2026-12-22/.test(r.dieu_khoan)); ok(r.co_so.gia_dong > 0);
});

(async () => {
  if (process.argv[2]) { console.log(JSON.stringify(await call(process.argv[2], JSON.parse(process.argv[3] || '{}')), null, 1)); return; }
  for (const [n, f] of jobs) { try { await f(); pass++; console.log('  ✓ ' + n); } catch (e) { failn++; console.log('  ✗ ' + n + '\n    ' + (e.stack || e).split('\n').slice(0, 4).join('\n    ')); } } console.log((failn ? 'HỎNG ' + failn : 'ĐẠT') + ' ' + pass + '/' + jobs.length); process.exit(failn ? 1 : 0);
})();
