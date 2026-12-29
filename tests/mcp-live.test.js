// Kiểm thử công cụ MCP trong_phien (supabase/functions/vst-mcp/live.js) và bảng giá trong phiên (web.js quoteOf) với nguồn giả: node tests/mcp-live.test.js
const F = require('./mcp-fake.js'), { test, call, eq, ok, near, rejects, shape, net, K } = F;
const T = Date.parse('2026-12-29T10:31:20+07:00'), D0 = Date.parse('2026-12-29T00:00:00+07:00') / 1000, sec = (s) => VST.universe.info[s].sector;
let clock = F.NOW; Date.now = () => clock; const at = async (now, f) => { clock = now; try { return await f(); } finally { clock = F.NOW; } };
const prev = (s) => F.at(s, F.LAST), mins = (s) => { // nến phút 9:15–10:30 ngày 29/12; ngân hàng dồn tiền sau 10:15, HPG tăng tốc 10:20–10:24, khối lượng HPG rất lớn
  const p = prev(s), l = []; for (let m = 555; m <= 630; m++) { const up = s === 'HPG' && m >= 620 ? Math.min(5, m - 619) * 0.005 : 0, c = p.c * (1 + up); l.push({ t: D0 + m * 60, c, v: Math.round((p.v / 255) * (s === 'HPG' ? 12 : 1) * (sec(s) === 'Ngân hàng' && m > 615 ? 20 : 1)) }); } return l; };
const total = (s) => mins(s).reduce((a, x) => a + x.v, 0) + 1000, asked = [];
F.extra.push((u, o, q) => {
  if (clock === F.NOW) return undefined;
  if (u.includes('dchart') && q('resolution') === '1') { const l = mins(q('symbol')).filter((x) => x.t >= +q('from') && x.t <= +q('to')); return { s: 'ok', t: l.map((x) => x.t), o: l.map((x) => x.c), h: l.map((x) => x.c), l: l.map((x) => x.c), c: l.map((x) => x.c), v: l.map((x) => x.v) }; }
  if (u.includes('symbols/getList')) return JSON.parse(o.body).symbols.map((s) => { const p = prev(s), c = p.c * (s === 'HPG' ? 1.025 : 1), lv = (d) => [1, 2, 3].map((i) => ({ price: Math.round((c + d * i * 0.05) * 1000), volume: s === 'VCB' && d < 0 && i === 2 ? 9e6 : 5000 })); return { listingInfo: { symbol: s, refPrice: p.c * 1000, ceiling: p.c * 1070, floor: p.c * 930 }, bidAsk: { bidPrices: lv(-1), askPrices: lv(1), time: '2026-12-29T03:31:00Z' }, matchPrice: { matchPrice: c * 1000, matchVol: 1000, accumulatedVolume: total(s), highest: c * 1000, lowest: p.c * 1000, foreignBuyVolume: 1e5, foreignBuyValue: 5e9, foreignSellVolume: 5e4, foreignSellValue: s === 'VCB' ? 9e9 : 2e9, session: 'LO', time: '2026-12-29T03:31:00Z' } }; });
  if (u.includes('LEData')) { const b = JSON.parse(o.body); asked.push(b.symbol); const c = Math.round(prev(b.symbol).c * 1000), hi = b.truncTime ? +b.truncTime - 5 : T / 1000 - 10; return Array.from({ length: 100 }, (_, i) => ({ id: hi - i * 5, truncTime: hi - i * 5, matchPrice: c, matchVol: b.symbol === 'MBB' && i === 20 ? 4e6 : 20000, matchType: 'b' })).filter((x) => x.truncTime > D0 + 9.25 * 3600); }
  return undefined;
});

test('tiền đang vào: đúng khung giờ, trùng hàm của web, ngân hàng dẫn đầu', () => at(T, async () => {
  const r = shape(await call('trong_phien', { muc: 'tien_dang_vao' }, T)), x = r.tien_dang_vao; ok(x, r.thieu.join('|')); eq([r.phien, x.tu, x.den], ['2026-12-29', '10:16', '10:31']); ok(/Đang giao dịch, số tạm tính/.test(r.trang_thai)); eq(x.nganh[0].nganh, 'Ngân hàng');
  const W = VST.flow, syms = Object.entries((await K.lastDay(T)).rows).filter(([s, v]) => VST.universe.info[s] && v.value > 0).sort((a, b) => b[1].value - a[1].value).slice(0, 250).map((v) => v[0]), i = W.indexOfMinute(631);
  const items = (j) => syms.map((s) => { const z = W.series(mins(s).map((m) => ({ time: m.t, close: +m.c, volume: m.v })), W.dayKey(D0 + 3600)), c = prev(s).c * (s === 'HPG' ? 1.025 : 1); W.push(z, i, c, total(s)); const px = W.at(z.px, j); return { sector: sec(s), value: W.at(z.val, j) || 0, pct: (px / prev(s).c - 1) * 100 }; });
  const w = W.flowWindow(W.sectorAgg(items(i - 15)), W.sectorAgg(items(i))); eq(x.nganh.map((n) => n.nganh), w.slice(0, 8).map((n) => n.sector)); near(x.nganh[0].tien_vao_ty, w[0].value / 1e9, 0.06); near(x.nganh[0].ty_trong_pct, w[0].share, 0.06);
  const f = x.khoi_ngoai_theo_nganh; ok(f.length > 5 && f.every((n) => Math.abs(n.mua_ty - n.ban_ty - n.rong_ty) < 0.11)); eq(x.tung_nua_gio.map((n) => n.tu + '-' + n.den), ['09:00-09:45', '09:45-10:15', '10:15-10:31']);
}));
test('tiền đang vào: xem lại một giờ, một sàn, giờ sai thì báo', () => at(T, async () => {
  const r = (await call('trong_phien', { muc: 'tien_dang_vao', moc: '10:00', cua_so_phut: 10, san: 'hose', so_dong: 3 }, T)).tien_dang_vao; eq([r.tu, r.den, r.nganh.length], ['09:50', '10:00', 3]); ok(!r.khoi_ngoai_theo_nganh); ok(r.ma.every((m) => VST.universe.info[m.ma].exchange === 'hose'));
  const b = await call('trong_phien', { muc: 'tien_dang_vao', moc: 'trưa' }, T); ok(/10:30/.test(b.thieu.join()));
}));
test('radar: sự kiện, lệnh lớn từ lệnh thật, lệnh kê lúc này', () => at(T, async () => {
  asked.length = 0; const r = shape(await call('trong_phien', { muc: 'radar', so_dong: 150 }, T)), x = r.radar; ok(x, r.thieu.join('|')); eq(x.so_ma_quet, 120);
  const has = (ma, loai) => x.su_kien.find((e) => e.ma === ma && e.loai === loai); const v = (await call('trong_phien', { muc: 'radar', loai: 'gtgd', so_dong: 150 }, T)).radar.su_kien.filter((e) => e.ma === 'HPG').pop(); ok(v && /gấp/.test(v.noi_dung), 'GTGD HPG'); ok(v.luc < '09:30', v.luc); ok(/^10:2[23]$/.test(has('HPG', 'Tăng tốc').luc)); ok(has('MBB', 'Lệnh lớn'), JSON.stringify([asked.includes('MBB'), x.dem_theo_loai, x.su_kien.filter((e) => e.ma === 'MBB' || e.loai === 'Lệnh lớn').slice(0, 5), r.thieu])); ok( /mua chủ động/.test(has('MBB', 'Lệnh lớn').noi_dung)); ok(x.su_kien.some((e) => e.loai === 'Mua chủ động'));
  ok(x.su_kien.every((e, i, l) => !i || l[i - 1].luc >= e.luc)); ok(!x.su_kien.some((e) => e.loai === 'Lệnh lớn' && e.luc < '10:20'), 'lệnh lớn chỉ trong 10 phút'); eq(x.lenh_ke_lon_luc_nay.map((w) => [w.ma, w.phia]), [['VCB', 'kê mua (đỡ giá)']]); ok(new Set(asked).size <= 40, 'hỏi lệnh ' + new Set(asked).size + ' mã'); eq(Object.values(x.dem_theo_loai).reduce((a, b) => a + b, 0), x.so_su_kien);
}));
test('radar: theo mã thì có từng lệnh cả phiên; lọc loại, giờ', () => at(T, async () => {
  const r = (await call('trong_phien', { muc: 'radar', ma: 'MBB, HPG' }, T)).radar; eq([r.so_ma_quet, r.tung_lenh_that.so_ma, r.tung_lenh_that.tu_luc], [2, 2, '09:00']);
  const l = (await call('trong_phien', { muc: 'radar', loai: 'tang_toc', tu_luc: '10:00' }, T)).radar; ok(l.su_kien.length && l.su_kien.every((e) => e.loai === 'Tăng tốc' && e.luc >= '10:00'));
  const b = await call('trong_phien', { muc: 'radar', loai: 'abc' }, T); ok(/Các mục/.test(b.thieu.join()));
}));
test('ngoài giờ: phiên đã chốt, khớp GTGD chốt', async () => {
  const r = shape(await call('trong_phien')), x = r.tien_dang_vao; eq([r.phien, r.trang_thai, x.den], [F.LAST, 'Phiên đã chốt', '14:45']); ok(r.radar.su_kien && r.radar.lenh_ke_lon_luc_nay === undefined); ok(/tối đa 5 mã/.test(r.thieu.join()));
  const all = (await call('trong_phien', { muc: 'tien_dang_vao', cua_so_phut: 240 })).tien_dang_vao, d = await K.lastDay(F.NOW), sum = Object.entries(d.rows).filter(([s]) => VST.universe.info[s]).map((v) => v[1].value).sort((a, b) => b - a).slice(0, 250).reduce((a, v) => a + v, 0) / 1e9; ok(all.tong_tien_vao_ty <= sum && all.tong_tien_vao_ty > sum * 0.9, all.tong_tien_vao_ty + ' / ' + sum);
});
test('trước 9:15: báo phiên chưa đủ số', () => { const t = Date.parse('2026-12-29T09:05:00+07:00'); return at(t, async () => { const r = await call('trong_phien', { muc: 'tien_dang_vao' }, t); eq(r.phien, F.LAST); ok(/2026-12-29 chưa đủ số/.test(r.trang_thai)); }); });
test('bảng giá và sổ lệnh trong phiên lấy được ba bước giá', () => at(T, async () => {
  const q = K.quoteOf({ listingInfo: { symbol: 'HPG', refPrice: 17800 }, matchPrice: { matchPrice: 18250, session: 'ATC', accumulatedVolume: 15906300, matchVol: 700300 }, bidAsk: {} }); eq([q.est, q.price, q.totalVol], [true, 18.25, 15906300]); near(q.pct, 2.528, 0.001); eq(K.quoteOf({}), null);
}));
test('nguồn hỏng thì nói rõ', () => at(T + 300000, async () => { net['symbols/getList'] = false; net.LEData = false; try { const r = await call('trong_phien', { muc: 'radar' }, T + 300000); ok(/lệnh kê lớn/.test(r.thieu.join()) && /từng lệnh khớp/.test(r.thieu.join()), r.thieu.join()); } finally { delete net['symbols/getList']; delete net.LEData; } }));
F.run();
