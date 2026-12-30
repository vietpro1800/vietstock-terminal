// Kiểm thử công cụ MCP thi_truong, ban_tin, doc_bao (supabase/functions/vst-mcp/market.js) với nguồn giả: node tests/mcp-market.test.js
// In một kết quả mẫu: node tests/mcp-market.test.js thi_truong '{"muc":"rrg"}'
const F = require('./mcp-fake.js'), { test, call, eq, ok, near, rejects, shape, net, K } = F;
const get = async (muc, a) => { const r = shape(await call('thi_truong', Object.assign({ muc }, a))); return r[muc] || (() => { throw new Error('thiếu ' + muc + ': ' + r.thieu.join(' | ')); })(); };

test('khoi_ngoai: lịch sử nhiều năm từ kho của web, tách HSX (gồm HNX) và UPCoM; kho hỏng thì còn 20 phiên và nói rõ', async () => {
  const rows = F.DATES.map((d, i) => [d, 1000 + (i % 9) * 100, 1300, d <= '2026-12-23' ? 50 : null, d <= '2026-12-23' ? 20 : null, i === 100 ? null : 100, i === 100 ? null : 50, 'fff', d >= '2018-08-30' ? 12 + i / 1e4 : null]), old = VST.mcp.host; let n = 0;
  VST.mcp.host = Object.assign({}, old, { rpc: async (f, b) => { n++; eq([f, b], ['foreign_history', {}]); return { at: 'x', rows }; } });
  try {
    const r = (await call('thi_truong', { muc: 'khoi_ngoai', khung: 'tat_ca' })).khoi_ngoai, l = r.lich_su, z = rows[rows.length - 1]; ok(n === 1, 'đọc kho ' + n);
    eq([r.phien, r.rong_ty, r.theo_san.hsx_gom_hnx.rong_ty, r.theo_san.upcom.rong_ty], ['2026-12-28', K.rnd((z[1] - z[2] + 50) / 1000, 1), (z[1] - z[2]) / 1000, 0.1]);
    eq([l.tu, l.den, l.moi_dong_la, l.tung_nam.length, l.dong.length], [F.DATES[0], '2026-12-28', 'một quý', 8, 32]);
    eq(l.dong.reduce((a, x) => a + x[3], 0), F.DATES.length); ok(!/undefined|NaN/.test(JSON.stringify(r)));
    const u = (await call('thi_truong', { muc: 'khoi_ngoai', khung: '1n', san: 'upcom' })).khoi_ngoai.lich_su; eq([u.san, u.moi_dong_la, u.dong.length], ['UPCoM', 'một tuần', 53]); eq(n, 1, 'giữ trong bộ nhớ');
    VST.mcp.host.rpc = async () => { throw new Error('rpc 500'); }; const b = await call('thi_truong', { muc: 'khoi_ngoai', khung: '5n' }, F.NOW - 3 * F.DAY); ok(!b.khoi_ngoai.lich_su && b.khoi_ngoai.tung_phien.length === 20); ok(b.thieu.some((x) => /nhiều năm/.test(x)), b.thieu.join());
  } finally { VST.mcp.host = old; }
});
test('mặc định và mọi mục đều có số', async () => {
  const r = shape(await call('thi_truong')); ['do_rong', 'nhiet_ke', 'nhip', 'noi_bat', 'khoi_ngoai'].forEach((k) => ok(r[k], k)); { const g = r.khoi_ngoai.theo_nganh; ok(g.length && g.every((x) => Math.abs(x.mua_ty - x.ban_ty - x.rong_ty) < 0.21) && g.some((x) => x.mua_ty > 0), JSON.stringify(g)); }
  for (const k of r.cac_muc_khac) await get(k); eq(r.cac_muc_khac.length + 5, K.MARKET_MUC.length);
  await rejects(call('thi_truong', { muc: K.MARKET_MUC.join(',') }), /tối đa 8/); await rejects(call('thi_truong', { muc: 'abc' }), /Các mục/);
});
test('độ rộng trùng phép đếm của trang Tổng quan', async () => {
  const d = await K.lastDay(F.NOW), by = VST.overview.breadthBy(VST.overview.boardRows(d.rows, {}, true, VST.priceboard.priceLimits, d.date)), r = await get('do_rong');
  eq([r.HOSE.tang, r.HOSE.giam, r.UPCoM.tang], [by.hose.up, by.hose.down, by.upcom.up]); eq(r.toan_thi_truong.tang, by.hose.up + by.hnx.up + by.upcom.up); eq(r.phien, F.LAST); ok(!r.HNX, 'HNX không còn cổ phiếu từ 28/12');
});
test('nhiệt kế, nhịp, độ rộng nâng cao trùng hàm của web', async () => {
  const h = await K.health(F.NOW), r = await get('nhiet_ke'), n = await get('nhip'), b = await get('do_rong_nang_cao'); eq(r.diem, h.res.last.score); eq(r.tung_phan.length, 5);
  const l = h.timing.days[h.timing.days.length - 1]; eq(n.trang_thai, VST.marketTiming.STATE[l.state]); eq(n.so_ngay_phan_phoi_trong_25_phien, l.dist); near(b.tren_ma50_pct, h.series.ma[50][h.series.dates.length - 1], 0.06);
});
test('RRG: ngành và mã trong ngành, lọc thanh khoản', async () => {
  const r = await get('rrg'), s = await get('rrg', { nganh: 'ngân hàng', khung_rrg: 'tuan' }); ok(r.danh_sach.length > 10); ok(r.danh_sach.every((x) => Object.values(VST.rrg.QUADRANTS).includes(x.vung) && x.duoi.length <= 9)); eq(s.nganh, 'Ngân hàng'); ok(s.danh_sach.some((x) => x.ten === 'VCB'));
  const one = r.danh_sach[0]; eq(one.vung, VST.rrg.QUADRANTS[VST.rrg.quadrant(one.rs_ratio, one.rs_momentum)]);
  const miss = await call('thi_truong', { muc: 'rrg', nganh: 'không có' }); ok(/Không có ngành/.test(miss.thieu.join()));
});
test('dòng tiền ngành, bản đồ nhiệt, bảng giá, RS theo tham số', async () => {
  const f = await get('dong_tien_nganh', { so_phien: 5 }), h = await get('ban_do_nhiet', { ky: '1_thang' }), t = await get('bang_gia', { ma: 'HPG, VCB' }), s = await get('suc_manh_gia', { xem: 'yeu_nhat', so_dong: 5 });
  eq(f.so_phien, 5); ok(f.nganh[0].rong_ty >= f.nganh[f.nganh.length - 1].rong_ty); ok(h.nganh.length > 10 && h.tang_manh_nhat[0].thay_doi_pct >= h.giam_manh_nhat[0].thay_doi_pct); eq(t.bang.map((x) => x.ma), ['HPG', 'VCB']);
  const c = F.at('HPG', F.LAST); near(t.bang[0].gia_dong, c.c * 1000, 1); near(t.bang[0].thay_doi_pct, (c.c / c.prev - 1) * 100, 0.006); ok(s.ma[0].rs <= s.ma[4].rs);
});
test('đáy lớn: hai mức, đúng hàm find', async () => { const a = await get('day_lon'), b = await get('day_lon', { muc_giam: '15' }), m = await K.market(F.NOW); eq(a.cac_day.length, VST.bottoms.find(m.index.map((x) => x.close), 0.2, 0.2).length); ok(b.cac_day.length >= a.cac_day.length);  const g = a.nganh_sau_day, h = b.nganh_sau_day; eq([g.tung_day.length, h.tung_day.length, g.gop_cac_day['T+120'].so_day], [2, 9, 2]); eq(g.gop_cac_day['T+120'].nganh[0], { nganh: 'Dịch vụ tài chính', tang_trung_vi_pct: 58.1, hon_vnindex_trung_vi: 31.8, so_lan_dan_dau: 1, so_lan_hon_vnindex: 1, so_day: 2 }); eq(Object.keys(h.tung_day[8].sau['T+60'].dan_dau)[0], 'Ngân hàng'); });
test('bản tin phiên, tuần, báo cáo: văn bản đủ mục, không ký hiệu lạ', async () => {
  for (const k of ['phien', 'tuan_nay', 'tuan_truoc', 'bao_cao']) { const r = shape(await call('ban_tin', { loai: k })); ok(r.van_ban.length > 600, k); ok(!/\*\*|undefined|NaN|null/.test(r.van_ban), k); }
  const p = await call('ban_tin', { loai: 'phien', kieu: 'gach_dau_dong' }); ok(/\n- Khối ngoại/.test(p.van_ban)); await rejects(call('ban_tin', { loai: 'x' }), /một trong/);
});
test('nguồn khối ngoại hỏng: bản tin vẫn soạn, ghi rõ phần thiếu', async () => {
  net['/foreigns'] = false; const late = F.NOW + 13 * 3600000; const r = await F.M.call('ban_tin', {}, late).catch((e) => e); delete net['/foreigns']; ok(r.van_ban, r.message);
});
test('đọc báo: báo nào hỏng thì nói rõ, lọc từ khóa theo tên công ty', async () => {
  F.extra.push((u) => (/vneconomy\.vn.*rss/.test(u) ? new Response('<rss><channel><item><title>Hòa Phát mở rộng Dung Quất</title><link>https://vneconomy.vn/a.htm</link><pubDate>Mon, 28 Dec 2026 05:00:00 +0700</pubDate><description>Thép</description></item></channel></rss>') : undefined));
  VST.companyNames && (await VST.companyNames.load()); const r = shape(await call('doc_bao', { tu_khoa: 'HPG' })); ok(r.tin.some((x) => x.bao === 'VnEconomy')); ok(r.thieu.some((x) => /CafeF/.test(x)) && !r.thieu.some((x) => /VnEconomy/.test(x)));
});
F.run();
