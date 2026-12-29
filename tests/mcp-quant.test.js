// Kiểm thử công cụ MCP chay_chien_luoc (supabase/functions/vst-mcp/quant.js) với nguồn giả: node tests/mcp-quant.test.js
// In một kết quả mẫu: node tests/mcp-quant.test.js chay_chien_luoc '{"ma":"HPG","chien_luoc":"breakout"}'
const F = require('./mcp-fake.js'), { test, call, eq, ok, near, rejects, shape, K, NOW } = F, Q = VST.quant, bt = VST.backtest;
const go = async (a) => shape(await call('chay_chien_luoc', a));

test('chạy một mã: trùng Q.portfolio với thiết lập của trang Quant', async () => {
  const r = await go({ ma: 'HPG', chien_luoc: 'priceMa', so_nam: 5 }); ok(r.ket_qua.so_lenh > 5, 'ít lệnh ' + r.ket_qua.so_lenh);
  const all = await K.history('HPG', 0, NOW), ix = await K.history('VNINDEX', 0, NOW), start = Math.floor(NOW / 1000) - Math.round(5 * 365.25) * 86400;
  const p = Q.portfolio({ symbols: ['HPG'], bars: { HPG: all }, index: ix, market: ix }, { def: { mode: 'preset', strategy: 'priceMa', params: {} }, capital: 1e9, costs: bt.DEFAULT_COSTS, start, maxPositions: 1, positionPct: 1, slippage: 0.001, bands: { HPG: VST.exchanges.band('HPG', 'hose') }, settleAfternoon: true, rankBy: 'momentum' }), m = Q.summary(p, 250);
  eq(r.ket_qua.so_lenh, m.trades); near(r.ket_qua.tong_lai_pct, m.totalReturn * 100, 0.5); ok(r.so_voi.mua_va_giu_ma_nay); ok(r.chi_phi_an_mat_moi_nam_diem_pct > 0); ok(r.danh_gia.ket_luan); eq(r.tung_nam.length, 6); ok(r.da_do_tren_ca_thi_truong.so_lieu);
});
test('chạy rổ, mẫu nổi tiếng, công thức, đổi tham số', async () => {
  const r = await go({ ma: 'HPG,VCB,FPT,MWG,SSI', chien_luoc: '33', tham_so: 'lookback=10,volMult=0' }); ok(/Đỉnh N phiên 10/.test(r.chien_luoc)); ok(r.so_voi.mua_deu_ca_ro && r.so_voi.chi_so); const l = await go({ ma: 'HPG,VCB,FPT,MWG', chien_luoc: 'turtle1' }); eq(l.chien_luoc, 'Turtle hệ thống 1');
  const f = await go({ ma: 'HPG,VCB', cong_thuc: 'n = 20\nmua = cross(close, ma(close, n))\nban = close < ma(close, n)' }); ok(f.ket_qua.so_lenh > 3); await rejects(call('chay_chien_luoc', { ma: 'HPG', cong_thuc: 'mua = abc(' }), /Dòng 1/); await rejects(call('chay_chien_luoc', { ma: 'HPG', chien_luoc: 'xyz' }), /Không có chiến lược/); await rejects(call('chay_chien_luoc', { ma: 'HPG', chien_luoc: 'breakout', tham_so: 'abc=1' }), /lookback/);
});
test('thị trường khác: phí riêng, không T+2; trộn thị trường thì báo', async () => {
  for (const ma of ['AAPL,MSFT,NVDA', 'BTC,ETH', 'XAUUSD', 'majors', 'mag7']) { const r = await go({ ma, chien_luoc: 'maCross' }); ok(/không đòn bẩy/.test(r.thiet_lap.gia_dinh)); } await rejects(call('chay_chien_luoc', { ma: 'HPG,AAPL', chien_luoc: 'maCross' }), /cùng một thị trường/); await rejects(call('chay_chien_luoc', { ma: 'BTC', chien_luoc: 'relStrength' }), /VN-Index/);
});
test('xếp hạng mọi chiến lược, sắp đúng thứ tự', async () => { const r = await go({ viec: 'xep_hang', ma: 'HPG', so_dong: 60, xep_theo: 'sharpe' }); ok(r.so_chien_luoc > 50); const v = r.bang.filter((x) => x.so_lenh).map((x) => x.sharpe); v.forEach((x, i) => ok(!i || v[i - 1] >= x)); ok(/Đừng chọn/.test(r.canh_bao)); const c = await go({ viec: 'xep_hang', ma: 'BTC' }); eq(c.bang.length, 15); await rejects(call('chay_chien_luoc', { viec: 'xep_hang', ma: 'VN30' }), /tối đa 10/); });
test('tối ưu tham số có kiểm chống khớp quá mức', async () => { const r = await go({ viec: 'toi_uu', ma: 'HPG', chien_luoc: 'maCross', so_nam: 5 }); ok(r.so_bo_da_thu >= 4 && r.kiem_chong_khop_qua_muc.do_chac_pct != null && r.ket_luan); });
test('xoay vòng nhân tố, mẫu cần cả thị trường thì nói rõ', async () => { const r = await go({ viec: 'xoay_vong', nhan_to: 'momentum:50,lowvol:50' }); ok(r.xep_hang_hom_nay.length && r.ket_qua.so_lenh); const c = await go({ chien_luoc: 'calmhigh' }); ok(/cả thị trường/.test(c.thieu.join()) && c.da_do_tren_ca_thi_truong); await go({ ma: 'top10', viec: 'xoay_vong', nhan_to: 'momentum' }); await rejects(call('chay_chien_luoc', { viec: 'xoay_vong', nhan_to: 'value' }), /Nhân tố/); });
test('báo hiệu trùng signals.find', async () => { const r = await go({ viec: 'bao_hieu', ma: 'HPG,VCB', chien_luoc: 'priceMa', so_phien: 30 }), b = await K.history('HPG', 0, NOW), n = VST.signals.find(b, [{ id: 'priceMa' }], 30, {}).length; eq(r.tin_hieu.filter((x) => x.ma === 'HPG').length, n); await go({ viec: 'bao_hieu' }); await go({ viec: 'bao_hieu', ma: 'BTC,ETH', moi_chien_luoc: true }); });
test('phái sinh, danh sách', async () => { const r = await go({ viec: 'phai_sinh', chieu: 'hai_chieu' }); ok(r.bang.length === 15 && r.giu_mua_lien_tuc); for (const t of ['viet_nam', 'my', 'forex', 'coin']) { const d = await go({ viec: 'danh_sach', thi_truong: t }); ok(d.chien_luoc.length > 30 && d.cong_thuc.ham.length > 20); } });
F.run();
