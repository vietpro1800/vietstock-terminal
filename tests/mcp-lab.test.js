// Kiểm thử công cụ MCP phan_tich_ma, phan_tich_nhieu_ma, tinh_toan (supabase/functions/vst-mcp/lab.js) với nguồn giả: node tests/mcp-lab.test.js
// In một kết quả mẫu: node tests/mcp-lab.test.js phan_tich_ma '{"ma":"HPG","muc":"mua_vu"}'
const F = require('./mcp-fake.js'), { test, call, eq, ok, near, rejects, shape, net, K, NOW } = F;
const one = async (ma, muc, a) => { const r = shape(await call('phan_tich_ma', Object.assign({ ma, muc }, a))); return r[muc] || (() => { throw new Error(ma + ' thiếu ' + muc + ': ' + r.thieu.join(' | ')); })(); };
const ALL = 'kham_nhanh,mua_vu,roi_sao_nua,lich_su_lap_lai,ho_so_rui_ro,kenh_dai_han,trong_phien,vi_sao,dem_qua,dinh_gia,ai_art,mau_hinh'.split(',');

test('mọi mục chạy được với mã Việt Nam, danh sách mục khớp', async () => { for (const k of ALL) await one('HPG', k); const r = await call('phan_tich_ma', { ma: 'HPG' }); eq(r.cac_muc_khac.length, ALL.length); ok(r.kham_nhanh.length >= 5); await rejects(call('phan_tich_ma', { ma: 'HPG', muc: ALL.join(',') }), /tối đa 6/); });
test('mã Mỹ, coin, vàng, Forex, vàng SJC, dầu, chỉ số', async () => {
  for (const s of ['AAPL', 'BTC', 'XAUUSD', 'EURUSD', 'VNINDEX', 'XAUSJC', 'USOIL']) for (const k of ['kham_nhanh', 'mua_vu', 'roi_sao_nua', 'ho_so_rui_ro', 'kenh_dai_han', 'ai_art']) await one(s, k);
  for (const s of ['AAPL', 'BTC']) for (const k of ['trong_phien', 'mau_hinh', 'lich_su_lap_lai']) await one(s, k); await one('AAPL', 'vi_sao');
  const e = await call('phan_tich_ma', { ma: 'GBPUSD', muc: 'trong_phien,dem_qua,dinh_gia' }); ok(/giá mỗi ngày/.test(e.thieu.join())); ok(e.thieu.length >= 3); eq((await call('phan_tich_ma', { ma: 'BTC', muc: 'kham_nhanh' })).don_vi_gia, 'USD');
});
test('mùa vụ trùng hàm của trang', async () => {
  const b = await K.history('HPG', 0, NOW), S = VST.season, t = Math.floor((NOW / 1000 + 25200) / 86400), ms = S.monthStats(S.monthly(S.toSeries(b), t), { fromYear: 2017 }), r = await one('HPG', 'mua_vu');
  r.theo_thang.forEach((m, i) => { eq(m.so_lan, ms[i].n); if (ms[i].n) near(m.trung_binh_pct, ms[i].mean * 100, 0.006); }); eq((await one('HPG', 'mua_vu', { tru_chi_so: true })).da_tru_chi_so, 'VN-Index');
});
test('rồi sao nữa: điều kiện tùy chọn, tên sai thì báo danh sách', async () => {
  const r = await one('HPG', 'roi_sao_nua', { dieu_kien: 'drop:3/1' }), P = VST.precedent, b = await K.history('HPG', 0, NOW), c = P.cond('drop'), a = P.cleanArgs(c, Object.fromEntries(c.params.map((p, i) => [p.key, [3, 1][i]])));
  eq(r.so_lan, P.find(P.prep(b), [{ id: 'drop', args: a }], 10).length); const bad = await call('phan_tich_ma', { ma: 'HPG', muc: 'roi_sao_nua', dieu_kien: 'abc' }); ok(/Chọn trong: drop/.test(bad.thieu.join()));
});
test('rủi ro: khả năng chạm mức giá người dùng đưa (đồng)', async () => { const p = F.at('HPG', F.LAST).c * 1000, r = await one('HPG', 'ho_so_rui_ro', { gia_muc_tieu: p * 1.05, gia_cat_lo: p * 0.95 }), v = r.vung_gia_sap_toi; near(v.gia_hien_tai, p, 10); ok(v.cham_muc_tieu_pct >= 0 && v.cham_cat_lo_pct >= 0); ok(v.kha_nang_90pct[0] < v.kha_nang_50pct[0]); });
test('vì sao tăng giảm: ba phần cộng lại bằng mã', async () => { (await one('HPG', 'vi_sao')).cac_khoang.forEach((x) => near(x.do_thi_truong_pct + x.do_nganh_pct + x.rieng_cua_ma_pct, x.ma_pct, 0.21)); });
test('AI Art có mốc theo ngày và vùng giá', async () => { const r = await one('HPG', 'ai_art'); ok(!/Chưa đủ dữ liệu/.test(JSON.stringify(r.tung_muc.slice(0, 9)))); ok(r.cac_vung.length); ok(r.doc_nhanh.length >= 2); });
test('định giá: tự điền, ghi đè bằng tay, không phải cổ phiếu thì báo', async () => {
  const r = await one('HPG', 'dinh_gia'), m = await one('HPG', 'dinh_gia', { eps: 3000, pe_muc_tieu: 10 }); ok(r.so_dau_vao.eps > 0); eq(m.so_dau_vao.eps, 3000); eq(m.cac_cach.find((x) => /P\/E/.test(x.cach)).gia_tri, 30000); ok(r.pe_5_nam);
  ok(/chỉ áp dụng cho cổ phiếu/.test((await call('phan_tich_ma', { ma: 'BTC', muc: 'dinh_gia' })).thieu.join())); const u = await one('AAPL', 'dinh_gia'); ok(u.thieu_so); ok((await one('AAPL', 'dinh_gia', { eps: 7, bvps: 5 })).gop_lai);
});
test('nhiều mã: đủ 5 công cụ, trộn thị trường', async () => {
  const c = shape(await call('phan_tich_nhieu_ma', { cong_cu: 'tuong_quan', ma: 'HPG, VCB, FPT, BTC' })); eq(c.ma_tran.length, 4); eq(c.ma_tran[0].voi[0], 1); ok(c.beta.tung_ma.length === 4);
  const two = shape(await call('phan_tich_nhieu_ma', { cong_cu: 'tuong_quan', ma: 'HPG HSG', tan_suat: 'tuan', so_nam: 3 })); ok(two.hai_ma.lech_pha.length > 3);
  const f = shape(await call('phan_tich_nhieu_ma', { cong_cu: 'toi_uu_danh_muc', ma: 'HPG,VCB,FPT,MWG' })); eq(f.cac_cach_chia.length, 6); f.cac_cach_chia.forEach((x) => { near(x.ty_trong.reduce((a, b) => a + b.pct, 0), 100, 0.4); ok(x.ty_trong.every((t) => t.pct <= 40.1 && t.so_luong % 100 === 0)); }); ok(f.kiem_chung);
  const p = shape(await call('phan_tich_nhieu_ma', { cong_cu: 'cap_ma', ma: 'VCB,BID,CTG' })); eq(p.cac_cap.length, 3); ok(shape(await call('phan_tich_nhieu_ma', { cong_cu: 'cap_ma', ma: 'VCB,BID' })).chay_thu.giu_moi_ma_mot_nua);
  const r = shape(await call('phan_tich_nhieu_ma', { cong_cu: 'dua_tai_san' })); eq(r.xep_hang.length, 6); ok(r.xep_hang[0].tong_lai_pct >= r.xep_hang[5].tong_lai_pct); ok(r.tung_nam.length >= 5);
  const a = shape(await call('phan_tich_nhieu_ma', { cong_cu: 'phan_bo_tai_san', ma: 'VNINDEX:50,XAUSJC:20,save:30', so_nam: 5, dang_co: 'VNINDEX:100,XAUSJC:50,save:30' })); eq(a.cac_cach_can_bang.length, 6); near(a.hom_nay_can_lam.lenh.reduce((x, y) => x + y.mua_ban, 0), 0, 0.05); eq(a.ty_trong.map((x) => x.pct), [50, 20, 30]);
  await rejects(call('phan_tich_nhieu_ma', { cong_cu: 'tuong_quan', ma: 'HPG' }), /từ 2 đến 20/); await rejects(call('phan_tich_nhieu_ma', { ma: 'HPG' }), /cong_cu/);
});
test('máy tính: khối lượng lệnh, chuỗi lệnh, giá vốn, ký quỹ, tích sản, lãi kép', async () => {
  const k = shape(await call('tinh_toan', { phep: 'khoi_luong_lenh', ma: 'HPG', von: 1e8, gia_mua: 26000, gia_cat_lo: 24500 })); eq(k.khoi_luong % 100, 0); ok(k.lo_tren_von_pct <= 1.001); ok(k.cac_muc_cat_lo_goi_y.length); ok(shape(await call('tinh_toan', { phep: 'khoi_luong_lenh', ma: 'BTC', von: 10000 })).khoi_luong > 0);
  eq(shape(await call('tinh_toan', { phep: 'gia_von', so_luong: 1000, gia_von: 30000, mua_them: 1000, gia_mua: 20000 })).sau_khi_mua_them.gia_von, 25000); near(shape(await call('tinh_toan', { phep: 'lai_kep', von: 100, lai_nam_pct: 10, so_nam: 1, moi_thang: 0 })).gia_tri, 110, 1);
  ok(shape(await call('tinh_toan', { phep: 'chuoi_lenh', ty_le_thang_pct: 45, loi_tren_lo: 2 })).kelly_pct > 0); ok(shape(await call('tinh_toan', { phep: 'ky_quy', von: 1e8, tien_vay: 1e8 })).bi_goi_ky_quy_khi_giam_pct); eq(shape(await call('tinh_toan', { phep: 'tich_san', ma: 'VNINDEX' })).so_sanh.length, 4);
  const fx = shape(await call('tinh_toan', { phep: 'khoi_luong_lenh', ma: 'GBPJPY', von: 10000, gia_mua: 192, gia_cat_lo: 191 })); eq(fx.cat_lo_pip, 100); near(fx.so_lo * fx.gia_tri_1_pip_moi_lo_usd * 100, 100, 2);
  await rejects(call('tinh_toan', { phep: 'gia_von', so_luong: 1 }), /Thiếu gia_von/); await rejects(call('tinh_toan', { phep: 'khoi_luong_lenh', gia_mua: 10 }), /Thiếu von/);
});
test('nguồn thế giới hỏng thì ghi thiếu, mục khác vẫn chạy', async () => { net['finance.yahoo'] = false; const r = await call('phan_tich_ma', { ma: 'HPG', muc: 'dem_qua,mau_hinh' }, NOW + 86400000 / 2); net['finance.yahoo'] = true; ok(r.mau_hinh); ok(r.thieu.some((x) => /S&P|không tải được/.test(x)) || r.dem_qua); });
F.run();
