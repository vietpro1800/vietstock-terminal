// Kiểm thử số liệu của máy chủ MCP (supabase/functions/vst-mcp/data.js) với nguồn giả: node tests/mcp-data.test.js
const path = require('path'), ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
['js/exchanges.js', 'js/universe.js', 'js/flow.js', 'supabase/functions/vst-mcp/data.js'].forEach((f) => require(path.join(ROOT, f)));
const M = VST.mcp, B = 1e9, NOW = Date.parse('2026-12-28T10:00:00Z'); // 17:00 giờ VN
let pass = 0, failn = 0;
const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const rejects = async (p, re) => { try { await p; } catch (e) { if (!e.user || !re.test(e.message)) throw new Error('lỗi khác: ' + e.message); return; } throw new Error('đáng ra phải lỗi'); };

// Nguồn giả: bảng → hàm trả dòng.
let tables = {}, urls = [], down = null;
globalThis.fetch = async (u) => {
  u = decodeURIComponent(String(u)); urls.push(u);
  if (down && down.test(u)) throw new Error('mạng');
  const t = Object.keys(tables).find((k) => u.includes('/v4/' + k + '?'));
  return { ok: true, json: async () => ({ data: t ? tables[t](u) : [], totalPages: 1 }) };
};
const st = (code, mt, d, o) => Object.keys(o).map((k) => ({ code: code, itemCode: +k, modelType: mt, reportType: 'QUARTER', fiscalDate: d, numericValue: o[k], createdDate: '2026-10-29 00:00:00', modifiedDate: '2026-10-29 00:00:00' }));
const names = [[2, 21001, 'Doanh thu thuần', 1, 3], [2, 23800, 'Lợi nhuận kế toán trước thuế', 1, 8], [2, 23000, 'Lợi nhuận sau thuế của Công ty mẹ', 1, 9], [2, 23001, 'Lãi cơ bản trên cổ phiếu', 1, 10], [2, 99, 'Mục nhỏ', 3, 4]].map((x) => ({ modelType: x[0], itemCode: x[1], itemVnName: x[2], displayLevel: x[3], displayOrder: x[4] }));

test('quý: lùi quý, đọc tên quý', () => {
  eq(M.qBack('2026-09-30', 1), '2026-06-30'); eq(M.qBack('2026-03-31', 1), '2025-12-31'); eq(M.qBack('2026-09-30', 4), '2025-09-30'); eq(M.qBack('2026-12-28', 1), '2026-09-30');
  eq(M.qParse('Q3/2026'), '2026-09-30'); eq(M.qParse('quý 1 2026'), '2026-03-31'); eq(M.qParse('2026Q4'), '2026-12-31'); eq(M.qParse(''), null);
});
test('kết quả quý: so quý trước, cùng kỳ, lũy kế, 4 quý; thiếu thì null và ghi vào thieu', async () => {
  const q = ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30', '2025-06-30', '2025-03-31', '2024-12-31'], rev = [120, 100, 90, 80, 100, 90, 60, 70];
  tables = { financial_models: () => names, financial_statements: () => q.flatMap((d, i) => st('AAA', 2, d, Object.assign({ 21001: rev[i] * B, 23100: rev[i] * B / 4, 23800: 10 * B, 23000: (i === 4 ? -5 : 8) * B, 23001: 1081 }, i === 5 ? {} : { 23003: 8 * B }))) };
  const r = await M.call('ket_qua_quy', { ma: 'aaa' }, NOW), d = r.so_chinh.doanh_thu_thuan;
  eq([r.quy, d.quy_nay, d.quy_truoc, d.so_quy_truoc_pct, d.cung_ky, d.so_cung_ky_pct], ['Q3/2026', 120, 100, 20, 100, 20]);
  eq([d.luy_ke_nam, d.luy_ke_cung_ky, d.luy_ke_so_cung_ky_pct, d.bon_quy_gan_nhat, d.bon_quy_so_cung_ky_pct], [310, 250, 24, 390, 21.9]);
  eq([r.so_chinh.loi_nhuan_sau_thue_cong_ty_me.so_cung_ky_pct, r.so_chinh.loi_nhuan_sau_thue_cong_ty_me.luu_y], [null, 'kỳ so sánh âm nên không tính %']);
  eq(r.so_chinh.loi_nhuan_sau_thue.luy_ke_cung_ky, null, 'thiếu Q2/2025');
  eq(r.ty_le.bien_loi_nhuan_gop_pct, 25);
  eq(r.bang_chi_tiet.cot, ['Q3/2026', 'Q2/2026', 'Q1/2026', 'Q4/2025', 'Q3/2025']);
  eq(r.bang_chi_tiet.dong.map((x) => x.muc), ['Doanh thu thuần', 'Lợi nhuận kế toán trước thuế', 'Lợi nhuận sau thuế của Công ty mẹ', 'Lãi cơ bản trên cổ phiếu (đồng)']); eq(r.bang_chi_tiet.dong[3].so[0], 1081);
});
test('kết quả quý: ngân hàng dùng tổng thu nhập hoạt động; quý mới chưa có thì nói rõ', async () => {
  tables = { financial_models: () => [], financial_statements: () => st('BBB', 102, '2026-06-30', { 421701: 200 * B, 421900: 150 * B, 22200: 60 * B, 422900: 20 * B, 23800: 120 * B, 23003: 96 * B, 23000: 95 * B }) };
  const r = await M.call('ket_qua_quy', { ma: 'BBB' }, NOW);
  eq([r.loai_bao_cao, r.quy, r.so_chinh.tong_thu_nhap_hoat_dong.quy_nay, r.ty_le.chi_phi_tren_thu_nhap_pct, r.so_chinh.loi_nhuan_truoc_thue.quy_truoc], ['ngân hàng', 'Q2/2026', 200, 30, null]);
  if (!r.thieu.some((x) => /Q3\/2026: nguồn chưa có/.test(x))) throw new Error(JSON.stringify(r.thieu));
  await rejects(M.call('ket_qua_quy', { ma: 'BBB', quy: 'Q3/2026' }, NOW), /chưa có báo cáo Q3\/2026/);
});
test('tham số sai: báo bằng câu rõ', async () => {
  await rejects(M.call('ket_qua_quy', { ma: 'A;B' }, NOW), /3 ký tự/); await rejects(M.call('ket_qua_quy', { ma: 'AAA', quy: 'x' }, NOW), /Q3\/2026/);
  await rejects(M.call('gia_dinh_gia', { ma: '' }, NOW), /ít nhất một/); await rejects(M.call('gia_dinh_gia', { ma: Array.from({ length: 21 }, (_, i) => 'A' + (10 + i)) }, NOW), /tối đa 20/);
  await rejects(M.call('so_cuoi_phien', { ngay: '2027-01-05' }, NOW), /chưa tới/); await rejects(M.call('la', {}, NOW), /Không có công cụ/);
});
const px = (code, date, floor, ref, c, val, o) => Object.assign({ code: code, date: date, floor: floor, basicPrice: ref, ceilingPrice: ref * 1.07, floorPrice: ref * 0.93, open: ref, high: c, low: ref, close: c, nmVolume: val ? 1000 : 0, nmValue: val, ptVolume: 0, ptValue: 0 }, o);
test('giá: bỏ dòng trước giờ mở cửa, P/E thiếu thì null, mã lạ báo thiếu', async () => {
  tables = { stock_prices: () => [px('AAA', '2026-12-28', 'HOSE', 10, 10, 0), px('AAA', '2026-12-25', 'HOSE', 10, 10.5, 5 * B)], 'ratios/latest': () => [{ code: 'AAA', itemCode: '51003', reportDate: '2026-12-25', value: 1e12 }, { code: 'AAA', itemCode: '51012', reportDate: '2026-12-25', value: 1.234 }], foreigns: () => [{ code: 'AAA', tradingDate: '2026-12-25', netVal: -2e9 }] };
  const r = await M.call('gia_dinh_gia', { ma: 'AAA, zzz' }, Date.parse('2026-12-28T01:30:00Z')), a = r.co_phieu[0];
  eq([a.phien, a.trang_thai, a.gia_dong, a.thay_doi_dong, a.thay_doi_pct, a.gtgd_khop_lenh_ty, a.von_hoa_ty, a.pe, a.pb, a.khoi_ngoai_rong_ty, a.san], ['2026-12-25', 'đã chốt phiên', 10500, 500, 5, 5, 1000, null, 1.23, -2, 'HOSE']);
  if (!/P\/E/.test(a.thieu[0]) || !/Không có giá/.test(r.co_phieu[1].thieu[0])) throw new Error('thiếu ghi chú');
  eq(urls.some((u) => /ratios\/latest\?filter=itemCode:.*where=code:AAA,ZZZ/.test(u)), true);
});
// 300 mã HOSE: AA0…; vốn hóa bằng nhau; chỉ số khớp phép tính.
function market(day, over) {
  const L = Array.from({ length: 300 }, (_, i) => (i < 260 ? 'A' : 'Q') + String.fromCharCode(65 + Math.floor((i % 260) / 10)) + (i % 10)), up = (i) => (i % 3 === 0 ? 10.2 : i % 3 === 1 ? 9.9 : 10);
  const days = Array.from({ length: 25 }, (_, i) => new Date(Date.parse(day) - i * 86400000).toISOString().slice(0, 10)), sum = L.reduce((s, _, i) => s + (up(i) - 10), 0) / (300 * 10) * 1000;
  return Object.assign({
    vnmarket_prices: () => days.flatMap((d, i) => [{ code: 'VNINDEX', date: d, close: 1000 + (i ? 0 : sum), change: i ? 1 : sum, pctChange: 0.1, open: 1, high: 2, low: 1, nmVolume: 5e8, nmValue: (i ? 1000 : 1200) * B, ptValue: 100 * B }, { code: 'UPCOM', date: d, close: 100, change: 0, pctChange: 0, nmVolume: 1e6, nmValue: 10 * B, ptValue: 0 }]),
    stock_prices: () => L.map((s, i) => px(s, day, 'HOSE', 10, up(i), (i + 1) * B)).concat([px('UPA', day, 'UPCOM', 10, 11, 0)]),
    ratios: (u) => (over && over.capDay && !u.includes(over.capDay) ? [] : L.map((s, i) => ({ code: s, value: up(i) * 1e9 }))),
    foreigns: (u) => (u.includes('type:STOCK') ? [{ code: 'AA0', netVal: 5 * B }, { code: 'AA1', netVal: -9 * B }] : days.flatMap((d, i) => [{ code: 'STOCK_HOSE', tradingDate: d, buyVal: 10 * B, sellVal: i < 3 ? 14 * B : 5 * B, netVal: i < 3 ? -4 * B : 5 * B }, { code: 'VNINDEX', tradingDate: d, buyVal: 1, sellVal: 1, netVal: -5 * B }])),
    proprietary_trading: () => [{ code: 'VNINDEX', buyingVal: 5 * B, sellingVal: 6 * B, netVal: -B }, { code: 'AA2', netVal: 2 * B }, { code: 'E1VFVN30', type: 'ETF', floor: 'HOSE', netVal: 3 * B }, { code: 'CHPG2601', type: 'CW', floor: 'HOSE', netVal: 9 * B }],
  }, over && over.t);
}
test('cuối phiên: thanh khoản, độ rộng, tác động, khối ngoại, tự doanh', async () => {
  tables = market('2026-11-20');
  const r = await M.call('so_cuoi_phien', { ngay: '2026-11-20', so_ma: 3 }, NOW);
  eq(r.trang_thai, 'đã chốt phiên'); eq(r.chi_so.map((x) => x.ten), ['VN-Index', 'UPCoM-Index']);
  eq([r.thanh_khoan.gtgd_khop_lenh_ty, r.thanh_khoan.so_phien_truoc_pct, r.thanh_khoan.so_tb20_phien_pct, r.thanh_khoan.tong_gtgd_ty], [1210, 19.8, 19.8, 1310]);
  eq(r.do_rong, { HOSE: { tang: 100, giam: 100, dung_gia: 100, tran: 0, san: 0 } });
  eq([r.khoi_ngoai.rong_ty, r.khoi_ngoai.so_phien_lien_tiep_cung_chieu, r.khoi_ngoai.rong_hose_gom_etf_chung_quyen_ty, r.khoi_ngoai.mua_rong_nhieu_nhat[0].ma, r.khoi_ngoai.ban_rong_nhieu_nhat[0]], [-4, 3, -5, 'AA0', { ma: 'AA1', rong_ty: -9 }]);
  eq([r.tu_doanh.rong_ty, r.tu_doanh.rong_gom_etf_ty, r.tu_doanh.mua_rong_nhieu_nhat], [-1, 2, [{ ma: 'AA2', rong_ty: 2 }]]); eq(r.tang_giam_manh.tang.length, 3); eq(r.tac_dong_vnindex.keo_tang.length, 3);
  if (Math.abs(r.tac_dong_vnindex.tong_moi_ma_diem - 3.33) > 0.05) throw new Error('tổng tác động ' + r.tac_dong_vnindex.tong_moi_ma_diem);
});
test('cuối phiên: chỉ số lệch phép tính thì không đưa mã tác động; phần phụ hỏng vẫn trả phần còn lại; cuối tuần báo không có phiên', async () => {
  tables = market('2026-10-20'); const v = tables.vnmarket_prices; tables.vnmarket_prices = (u) => v(u).map((x) => (x.code === 'VNINDEX' && x.date === '2026-10-20' ? Object.assign(x, { change: 30 }) : x));
  down = /foreigns/;
  const r = await M.call('so_cuoi_phien', { ngay: '2026-10-20' }, NOW); down = null;
  eq([r.tac_dong_vnindex, r.khoi_ngoai], [null, null]);
  if (!r.thieu.some((x) => /phép tính lệch/.test(x)) || !r.thieu.some((x) => /Khối ngoại/.test(x))) throw new Error(JSON.stringify(r.thieu));
  tables = market('2026-09-18'); await rejects(M.call('so_cuoi_phien', { ngay: '2026-09-19' }, NOW), /không có phiên/);
});
test('cuối phiên: vốn hóa phiên này chưa có thì dùng phiên trước', async () => {
  tables = market('2026-08-20', { capDay: '2026-08-19' });
  const r = await M.call('so_cuoi_phien', { ngay: '2026-08-20' }, NOW); if (!r.tac_dong_vnindex) throw new Error(JSON.stringify(r.thieu));
});
test('công cụ: tên hợp lệ, chỉ đọc, có lược đồ', () => { M.tools.forEach((t) => { if (!/^[a-z_]{3,40}$/.test(t.name) || !t.annotations.readOnlyHint || t.inputSchema.type !== 'object') throw new Error(t.name); }); });

(async () => {
  for (const [n, f] of jobs) { try { await f(); pass++; console.log('  ✓ ' + n); } catch (e) { failn++; console.log('  ✗ ' + n + '\n    ' + e.message); } }
  console.log(pass + ' đạt, ' + failn + ' lỗi'); process.exit(failn ? 1 : 0);
})();
