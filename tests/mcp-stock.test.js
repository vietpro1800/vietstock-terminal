// Kiểm thử công cụ MCP ho_so_ma (supabase/functions/vst-mcp/stock.js) với nguồn giả: node tests/mcp-stock.test.js
// In một kết quả mẫu: node tests/mcp-stock.test.js ho_so_ma '{"ma":"HPG","muc":"bao_cao"}'
const F = require('./mcp-fake.js'), { test, call, eq, ok, near, rejects, shape, net, K } = F;
const ALL = ['lanh_dao', 'co_dong', 'su_kien', 'tin_tuc', 'suc_manh_gia', 'tac_dong', 'so_lenh', 'dong_tien', 'vong_quay', 'khoi_ngoai', 'cung_nganh', 'rui_ro', 'bong_tuyet', 'tin_hieu', 'bao_cao'];

test('bỏ trống muc: bộ mặc định, nêu các mục còn lại', async () => {
  const r = shape(await call('ho_so_ma', { ma: 'hpg' })); eq([r.ma, r.ten, r.san], ['HPG', 'Tập đoàn Hòa Phát', 'HOSE']);
  ['lanh_dao', 'co_dong', 'su_kien', 'tin_tuc', 'khoi_ngoai', 'cung_nganh', 'rui_ro'].forEach((k) => ok(r[k], k)); ok(!r.bao_cao); ok(r.cac_muc_khac.includes('bao_cao'));
});
test('lấy hết: đủ 15 mục, mục nào cũng có số', async () => { const r = shape(await call('ho_so_ma', { ma: 'HPG', muc: 'tat_ca' })); ALL.forEach((k) => ok(r[k], 'thiếu ' + k + ': ' + r.thieu.join(' | '))); eq(r.cac_muc_khac, []); });
test('lãnh đạo: công bố HOSE quét ảnh thì báo thiếu số, kèm link gốc, không đoán', async () => {
  const r = await call('ho_so_ma', { ma: 'HPG', muc: 'lanh_dao, co_dong' }), a = r.lanh_dao.danh_sach.find((x) => x.nguoi === 'Đặng Ngọc Khánh'), b = r.lanh_dao.danh_sach.find((x) => x.nguoi === 'Nguyễn Thị Hoa');
  ok(/ảnh/.test(a.thieu)); ok(a.da_giao_dich_cp == null && a.cong_bo_goc.startsWith('https://')); ok(r.thieu.some((x) => /quét ảnh/.test(x)));
  eq([b.dang_ky_cp, b.truoc_pct, b.chieu, b.tu_ngay], [530000, 4.53, 'bán', '2026-12-29']); eq(r.lanh_dao.trong_90_ngay.dang_ky_ban_cp, 530000);
  const c = r.lanh_dao.danh_sach.find((x) => x.nguoi === 'Trần Tuấn Dương'); eq([c.chieu, c.da_giao_dich_cp, c.truoc_cp, c.sau_cp, c.thieu, c.so_lay_tu], ['bán', 150000, 1000000, 850000, undefined, 'bảng giao dịch nội bộ của Vietcap']);
  eq(r.co_dong.danh_sach.map((x) => [x.ten, x.ty_le_pct])[0], ['Trần Đình Long', 25.8]);
});
test('số trùng hàm của web: rủi ro, hạng RS, tác động chỉ số', async () => {
  const r = await call('ho_so_ma', { ma: 'HPG', muc: 'rui_ro,suc_manh_gia,tac_dong' }), from = K.addDays('2026-12-28', -3700), l = await K.bars('HPG', from, F.NOW), ix = await K.bars('VNINDEX', from, F.NOW), z = VST.overview.risk(l, ix);
  near(r.rui_ro.beta, z.beta, 0.006); near(r.rui_ro.sut_giam_lon_nhat_pct, z.maxDrawdown * 100, 0.06);
  const rs = await K.rs(F.NOW); eq(r.suc_manh_gia.hang_rs, rs.rows.find((x) => x.symbol === 'HPG').rs);
  const d = await K.lastDay(F.NOW), x = await K.impact(d); near(r.tac_dong.diem_vnindex, x.list.find((y) => y.symbol === 'HPG').points, 0.0006);
});
test('mục lạ, mã ngoài Việt Nam: báo rõ, không trả số bừa', async () => {
  await rejects(call('ho_so_ma', { ma: 'HPG', muc: 'xyz' }), /Các mục/); await rejects(call('ho_so_ma', { ma: 'BTC', muc: 'lanh_dao' }), /chỉ có cho cổ phiếu Việt Nam/);
  const r = shape(await call('ho_so_ma', { ma: 'BTC' })); ok(r.tin_tuc);
});
test('nguồn hỏng: mục đó vào thieu, mục khác vẫn trả', async () => {
  net['/shareholders'] = false; net['trading.vietcap'] = false;
  const r = await call('ho_so_ma', { ma: 'VCB', muc: 'co_dong,su_kien,dong_tien' }); delete net['/shareholders']; delete net['trading.vietcap'];
  ok(!r.co_dong && r.su_kien); ok(r.thieu.some((x) => /Cổ đông/.test(x))); ok(/ước tính/.test(r.dong_tien.ghi_chu)); eq(r.dong_tien.lenh_lon_tu_500_trieu, null);
});
F.run();
