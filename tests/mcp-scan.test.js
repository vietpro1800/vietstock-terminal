// Kiểm thử ba công cụ MCP đọc kết quả tính sẵn (supabase/functions/vst-mcp/scan.js): chạy vst-daily với nguồn giả rồi hỏi lại qua công cụ. node tests/mcp-scan.test.js
// In kết quả mẫu: node tests/mcp-scan.test.js <tên công cụ> '<tham số JSON>'
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..'); globalThis.window = globalThis;
const filesOf = (f) => Array.from(fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/^import 'https[^\n]*?vietstock-terminal\/[^\/']+\/([^']+)';/gm)).map((m) => m[1]);
Array.from(fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-mcp/all.js'), 'utf8').matchAll(/^import '(\.[^']+\.js)';/gm)).forEach((m) => require(path.join(ROOT, 'supabase/functions/vst-mcp', m[1])));
const M = VST.mcp;
const ok = (x, m) => { if (!x) throw new Error(m || 'sai'); }, eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const rejects = async (p, re) => { try { await p; } catch (e) { if (!e.user || !re.test(e.message)) throw new Error('lỗi khác: ' + e.message); return; } throw new Error('đáng ra phải lỗi'); };
let pass = 0, failn = 0, F, asked = []; const jobs = [], test = (n, f) => jobs.push([n, f]), NOW = Date.parse('2026-12-28T11:00:00Z'), call = (n, a, t) => M.call(n, a, t || NOW);

async function start() {
  const keep = ['edge', 'patterns', 'earnings', 'peRank'].filter((k) => VST[k]); // file nào vst-mcp không nạp thì gỡ ra sau khi vst-daily chạy, để công cụ chạy đúng như trên máy chủ
  filesOf('supabase/functions/vst-daily/index.ts').forEach((f) => require(path.join(ROOT, f)));
  F = require('./daily-sample.js')(VST, ok); await F.runAll(F.LAST); ['edge', 'patterns', 'earnings', 'peRank'].forEach((k) => { if (keep.indexOf(k) < 0) delete VST[k]; });
  M.host = { rest: async (q) => {
    asked.push(q); ok(/^daily_scan\?select=/.test(q), q); const p = /part=(eq|like)\.(\w+)/.exec(q), d = /day=eq\.([\d-]+)/.exec(q); if (d && d[1] !== F.LAST) return [];
    return Object.keys(F.store).filter((k) => k !== 'tam' && (p[1] === 'eq' ? k === p[2] : k[0] === p[2] && /^.\d+$/.test(k))).map((k) => ({ day: F.LAST, at: '2026-12-28T09:32:10.5+00:00', part: k, body: F.store[k] }));
  } };
}
test('kiểm chứng chứng quyền: bảng từng yếu tố, ghép điều kiện, mã đang đạt trùng js/cw-study.js', async () => {
  const r = await call('chung_quyen_phan_tich', { xem: 'kiem_chung' }), k = JSON.parse(F.store.kcw), C = VST.cwStudy; eq([r.tinh_den, r.giu_phien, r.so_ma, r.tung_yeu_to.length], [F.LAST, 5, F.CWT.length, C.FACTORS.length]); ok(r.mua_bat_ky.so_lan > 1000 && r.bo_tot_nhat.bo.length);
  const all = r.tung_yeu_to.find((x) => x.yeu_to === 'days').nhom.reduce((a, x) => a + x.so_lan, 0); eq(all, r.mua_bat_ky.so_lan);
  const g = r.tung_yeu_to.find((x) => x.yeu_to === 'money').nhom.find((x) => x.gia_tri === 'itm'), q = await call('chung_quyen_phan_tich', { xem: 'kiem_chung', dieu_kien: { money: 'itm' } }); eq(q.mua_dung_dieu_kien.lai_tb_pct, g.lai_tb_pct); eq(q.mua_dung_dieu_kien.so_lan, g.so_lan); ok(q.dang_dat.every((x) => k.syms.includes(x.ma)));
  await rejects(call('chung_quyen_phan_tich', { xem: 'kiem_chung', giu_phien: 4 }), /3, 5, 10, 20/); await rejects(call('chung_quyen_phan_tich', { xem: 'kiem_chung', dieu_kien: { abc: 'x' } }), /Các yếu tố/); await rejects(call('chung_quyen_phan_tich', {}), /xem là một trong/);
});
test('lọc mã: cùng kết quả với js/scan.js chạy trực tiếp', async () => {
  const from = Date.parse(F.LAST) - 420 * F.DAY, rows = F.ALL.map((s) => ({ symbol: s, m: VST.scan.metrics(F.series(s).filter((b) => Date.parse(b.date) >= from).map((b) => ({ time: Date.parse(b.date) / 1000, open: b.adOpen, high: b.adHigh, low: b.adLow, close: b.adClose, volume: b.nmVolume }))) }));
  for (const p of ['trend', 'breakout', 'rebound', 'money']) { const want = VST.scan.run(rows, VST.scan.PRESETS.find((x) => x.id === p).filters, 0).map((r) => r.symbol).sort(), r = await call('loc_ma', { mau_loc: p, so_dong: 60 }); eq(r.so_ma_dat, want.length, p); if (want.length <= 60) eq(r.ma.map((x) => x.ma).sort(), want, p); }
});
test('lọc mã: tiêu chí riêng, ngành, sàn, thứ tự', async () => {
  const r = await call('loc_ma', { tieu_chi: { rsi: { min: null, max: 45 }, edge: { min: 50 } }, sap_xep: 'rsi_thap' }); ok(r.ma.length && r.ma.every((x) => x.rsi14 <= 45 && x.diem_manh_ma_em >= 50)); ok(r.ma.every((x, i) => !i || x.rsi14 >= r.ma[i - 1].rsi14)); eq(r.phien, F.LAST); eq(r.tinh_luc, '2026-12-28 16:32');
  const b = await call('loc_ma', { nganh: 'ngan hang', san: 'HOSE', gtgd_tu: 0 }); ok(b.ma.length && b.ma.every((x) => x.nganh === 'Ngân hàng' && x.san === 'HOSE')); ok(b.dieu_kien[0].includes('Thanh khoản'));
  const e = await call('loc_ma', { ma: 'HPG, ZZZ' }); eq(e.ma.map((x) => x.ma), ['HPG']); ok(e.thieu.some((x) => /ZZZ/.test(x)));
});
test('lọc mã: tham số sai được báo rõ', async () => { await rejects(call('loc_ma', { tieu_chi: { abc: {} } }), /Các tiêu chí/); await rejects(call('loc_ma', { tieu_chi: { rsi: { tu: 3 } } }), /không có tham số/); await rejects(call('loc_ma', { tieu_chi: { aboveMa: { ma: '30' } } }), /không dùng được/); await rejects(call('loc_ma', { ngay: '2026-12-01' }), /Các phiên đang có: 2026-12-28/); await rejects(call('loc_ma', { nganh: 'xyz' }), /Các ngành/); });
test('điểm mua: danh sách, từng mã, ngày mai', async () => {
  const q = JSON.parse(F.store.quant), r = await call('diem_mua', {}); eq(r.so_diem_mua, q.buyTotal); ok(r.diem_mua.length <= 10 && r.diem_mua.every((x) => x.loai && x.ly_do.length && x.diem >= 80)); eq(r.mua_gi_ngay_mai.length, q.mai.length); ok(/70/.test(r.luat_ban) && /7%/.test(r.luat_ban)); ok(!/undefined|NaN/.test(JSON.stringify(r)));
  const s = q.rows[0][0], o = await call('diem_mua', { ma: s + ',AAA,ZZZ' }); eq(o.ma[0].diem, q.rows[0][1]); eq(Object.keys(o.ma[0].diem_tung_phan).length, 4); ok(o.thieu.some((x) => /ZZZ/.test(x))); await rejects(call('diem_mua', { nhom: 'x' }), /hom_nay/);
});
test('mẫu hình: lọc theo mẫu, chiều, trạng thái, số phiên', async () => {
  const r = await call('mau_hinh', {}); ok(r.tin_hieu.length && r.tin_hieu.every((x) => x.gtgd_tb20_ty >= 5 && (x.so_phien_truoc == null || x.so_phien_truoc < 3) && x.trang_thai)); ok(r.tin_hieu.every((x, i) => !i || x.diem_tin_cay <= r.tin_hieu[i - 1].diem_tin_cay));
  const u = await call('mau_hinh', { chieu: 'tang', trang_thai: 'dang_hinh_thanh', so_dong: 100 }); ok(u.tin_hieu.every((x) => x.chieu === 'tăng' && x.ngay_bao === null)); const h = await call('mau_hinh', { mau: 'hai đáy', so_phien: 10 }); ok(h.tin_hieu.every((x) => /Hai đáy/.test(x.mau))); await rejects(call('mau_hinh', { mau: 'khong co' }), /Các mẫu/);
});
test('kiểm trước khi mua: trùng VST.preBuy chạy trên cả rổ như trang web; sổ điểm mua', async () => {
  const K = M.kit, E = VST.edge, P = VST.preBuy, d = JSON.parse(F.store.diem), ds = JSON.parse(F.store.ds), from = Date.parse(F.LAST) - 420 * F.DAY, sector = (s) => VST.universe.info[s].sector || '', data = { symbols: ds.basket, bars: {} };
  const bar = (s) => F.series(s).filter((b) => Date.parse(b.date) >= from).map((b) => ({ time: Date.parse(b.date) / 1000, open: b.adOpen, high: b.adHigh, low: b.adLow, close: b.adClose, volume: b.nmVolume })); ds.basket.forEach((s) => { data.bars[s] = bar(s); });
  const pn = E.panel(data, sector, { sessions: 61 }), last = pn.at.get(pn.days[60]), kinds = {}; last.forEach((r, s) => { kinds[r.kind] = kinds[r.kind] || s; }); const keep = K.bars; K.bars = async () => bar('VCB');
  const thin = F.ALL.find((s) => !ds.basket.includes(s)); let n = 0;
  for (const s of Object.values(kinds).concat(thin)) {
    const r = await K.preBuy({ s, bars: bar(s), now: NOW, px: (v) => v }, {}, []), dt = { symbols: data.symbols, bars: Object.assign({}, data.bars, { [s]: bar(s) }) }, w = P.build({ sym: s, sector: sector(s), pn, data: dt, index: bar('VCB'), nearCeil: false, below100: null, note: '', events: null, earn: VST.earnings.info(s) });
    eq([r.ket_luan, r.diem, r.giai_thich], [w.head.title, w.row.score, w.head.text], s); const t = (x) => !['Thị trường', 'Sát trần', 'Lưu ý'].includes(x); eq(r.soat.filter((x) => t(x.muc)).map((x) => x.noi_dung), w.checks.filter((x) => t(x.title)).map((x) => x.text), s); eq(r.cung_nganh.map((x) => x.ma), w.peers.slice(0, 6).map((x) => x.symbol)); eq(r.diem_cac_phien.map((x) => x.diem), w.history.slice(-30).map((x) => x[1])); n++;
  }
  K.bars = keep; ok(n >= 4); const g = (await call('diem_mua', { nhom: 'so_diem_mua' })).so_diem_mua, tot = d.led.length; eq(g.con_giu_duoc.length + g.cham_luat_ban.length, d.led.filter((x) => x[5]).length); ok(g.hai_diem_mua_chinh.so_lan + g.dang_thu.so_lan === tot && g.so_voi_muc_chung.tung_loai.length > 2);
});
test('mẫu hình: thống kê cả thị trường và chạy thử danh mục', async () => {
  const t = await call('mau_hinh', { xem: 'thong_ke', giu_phien: 20 }), st = JSON.parse(F.store.tkmau); eq(t.mau.length, Object.keys(st.byId).length); ok(t.mau.every((x) => x.danh_gia && x.so_lan >= 0) && t.so_mau_bao_tang_cung_luc.length === 3); await rejects(call('mau_hinh', { xem: 'abc' }), /xem/);
  const c = await call('mau_hinh', { xem: 'chay_thu' }); eq(c.bo_luat.length, 4); ok(c.bo_luat[1].cac_cach_ban.length === 6 && c.bo_luat[1].lenh_gan_day[0].vi_sao); const h = await call('mau_hinh', {}); ok(h.tin_hieu.every((x) => x.thong_ke_mau && x.diem_tin_cay >= 0)); ok(JSON.stringify([t, c]).length < 90000 && !/NaN/.test(JSON.stringify([t, c])));
});
test('trả lời gọn: dưới 60 KB mỗi lượt; kho chỉ hỏi một lần cho cùng phiên', async () => { for (const [n, a] of [['loc_ma', { so_dong: 60, gtgd_tu: 0 }], ['diem_mua', { so_dong: 30 }], ['mau_hinh', { so_dong: 100, so_phien: 10, gtgd_tu: 0 }]]) { const k = JSON.stringify(await call(n, a)).length; ok(k < 60000, n + ' ' + k); } eq(asked.filter((q) => /like\.c/.test(q)).length, 1); });
test('chưa có phiên hôm nay thì nói rõ; trình duyệt không có kho thì báo', async () => { eq((await call('diem_mua', {})).moi_nhat, undefined); ok(/hôm nay chưa có/.test((await call('diem_mua', {}, Date.parse('2026-12-29T11:00:00Z'))).moi_nhat)); });

(async () => {
  await start(); if (process.argv[2]) { console.log(JSON.stringify(await call(process.argv[2], JSON.parse(process.argv[3] || '{}')), null, 1)); return; }
  for (const [n, f] of jobs) { try { await f(); pass++; console.log('  ✓ ' + n); } catch (e) { failn++; console.log('  ✗ ' + n + '\n    ' + (e.stack || e).split('\n').slice(0, 4).join('\n    ')); } } console.log((failn ? 'HỎNG ' + failn : 'ĐẠT') + ' ' + pass + '/' + jobs.length); process.exit(failn ? 1 : 0);
})();
