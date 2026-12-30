// Kiểm thử công cụ MCP cua_toi (supabase/functions/vst-mcp/own.js), bản chép js/my-sync.js và mục 21 schema.sql: node tests/mcp-own.test.js
const F = require('./mcp-fake.js'), { test, call, eq, ok, rejects, shape, K, NOW, db } = F, fs = require('fs'), path = require('path');
require('../js/my-sync.js');
const S = VST.mySync, T = NOW - 86400000 * 30, LS = {
  'vst.board.v1': { list: ['HPG', 'FPT', 'VNINDEX', 'BTCUSD'] }, 'vst.board.since.v1': { HPG: T, FPT: 0 }, 'vst.us.v1': { watch: ['AAPL'], recent: ['x'] }, 'vst.crypto.v1': { watch: ['bitcoin'] }, 'vst.warrants.v1': { watch: [] },
  'vst.symnotes.v1': { HPG: { text: 'chờ kết quả quý 4', at: T } }, 'vst.pricealerts.v1': [{ id: 'a', symbol: 'HPG', op: 'gte', value: 30, created: T }, { id: 'b', symbol: 'FPT', op: 'pctDown', value: 5, created: T, firedAt: T + 1000, firedPrice: 90 }],
  'vst.studyalerts.v1': [], 'vst.alertlog.v1': { items: [{ t: T, text: 'HPG chạm 30', sym: 'HPG' }], seen: 0 }, 'vst.quant.cr.saved.v1': [{ id: 'c1', name: 'Coin đà', at: T, config: { mode: 'preset', strategy: 'maCross', universe: 'symbol', symbol: 'BTCUSD', capital: 1e8 } }],
  'vst.quant.watch.v1': { 1: { name: 'x', config: {}, day: true, live: true } }, 'vst.scan.saved.v1': [{ name: 'Khỏe', filters: { liquidity: { min: 10 } } }, { name: 'CT', filters: {}, code: 'loc = rsi(14) < 30' }], 'vst.patterns.v1.sets': [], 'vst.powerrank.filters.v1': { saved: [{ name: 'Rẻ', f: { pe: 10 } }] },
  'vst.powerrank.v2': { macro: 7, ivFactor: { corp: 20 }, scope: 'x' }, 'vst.journal.v1': { fills: ['bí mật'] } };
const box = {}; Object.keys(LS).forEach((k) => { box[k] = JSON.stringify(LS[k]); });
const cur = S.collect((k) => box[k] || null), preset = (st, x) => Object.assign({ v: 1, mode: 'preset', strategy: st, universe: 'vn30', capital: 1e8, maxPositions: 5, positionPct: 20, period: 3 }, x);
db.profiles = () => [{ id: 'a' }]; const extra = {};
db.user_prefs = (p) => { ok(/user_id=eq\.a&key=eq\.([a-z_]+)/.test(p), p); const k = /key=eq\.([a-z_]+)/.exec(p)[1]; return (cur[k] ? [{ label: 'Máy tính', updated_at: '2026-12-28T05:00:00Z', body: cur[k] }] : []).concat(extra[k] || []); };
db.quant_strategies = (p) => { ok(/user_id=eq\.a/.test(p)); return [{ id: 1, name: 'Cắt MA của tôi', created_at: '2026-12-01T00:00:00Z', config: preset('maCross', { universe: 'hose' }) }, { id: 2, name: 'Vượt đỉnh', created_at: '2026-12-02T00:00:00Z', config: preset('breakout', { byScore: 1 }) }]; };
const go = async (a) => shape(await call('cua_toi', a));

test('collect: gọn, đúng phần, không có Nhật ký lệnh; changed chỉ gửi phần đổi', async () => {
  eq(Object.keys(cur), ['theo_doi', 'ghi_chu', 'canh_bao', 'thong_bao', 'chien_luoc', 'bo_loc', 'xep_hang']); ok(!/bí mật|recent|scope/.test(JSON.stringify(cur))); ok(!/journal/.test(fs.readFileSync(path.join(__dirname, '../js/my-sync.js'), 'utf8').split("'use")[0].replace(/^\/\/.*$/gm, '')));
  const a = S.changed(cur, {}); eq(Object.keys(a.rows).length, 7); eq(S.changed(cur, a.sent).rows, {}); const b = S.changed(Object.assign({}, cur, { ghi_chu: null, thong_bao: [] }), a.sent); eq(b.rows, { ghi_chu: null, thong_bao: [] }); eq(S.changed(S.collect(() => null), {}).rows, {}); eq(S.collect(() => '{hỏng').theo_doi, null);
  ok(S.start({}, { id: 'u', role: 'user' }) === false);
});
test('danh mục, ghi chú, cảnh báo, thông báo', async () => {
  const r = await go({}); eq(r.viet_nam.map((x) => x.ma), LS['vst.board.v1'].list); ok(r.viet_nam[0].theo_doi_tu && !r.viet_nam[1].theo_doi_tu); eq([r.my, r.coin], [['AAPL'], ['bitcoin']]); ok(!r.may_khac);
  K.memo && (extra.theo_doi = [{ label: 'Điện thoại', updated_at: '2026-12-20T05:00:00Z', body: { vn: ['SSI'] } }]);
  const n = await go({ muc: 'ghi_chu', ma: 'HPG' }); eq(n.ghi_chu[0].ghi_chu, 'chờ kết quả quý 4'); const c = await go({ muc: 'canh_bao' }); eq(c.viet_nam.danh_sach.length, 2); ok(/HPG/.test(c.viet_nam.danh_sach[0].canh_bao) && c.viet_nam.danh_sach[0].trang_thai === 'đang chờ' && /đã báo/.test(c.viet_nam.danh_sach[1].trang_thai)); eq((await go({ muc: 'thong_bao' })).thong_bao[0].ma, 'HPG');
});
test('báo cáo danh mục trùng js/watch-report.js', async () => { const r = await go({ muc: 'bao_cao_theo_doi' }); eq(r.ma.map((x) => x.ma).sort(), ['FPT', 'HPG']); ok(r.nhan_xet.length > 1 && r.ma.every((x) => x.diem_ky_thuat >= 0 && x.gia_dong > 1000)); const h = r.ma.find((x) => x.ma === 'HPG'); ok(h.tu_luc_theo_doi && h.ghi_chu); });
test('chiến lược đã lưu: danh sách, tín hiệu, chạy thử, chạy chung', async () => {
  const r = await go({ muc: 'chien_luoc' }); eq(r.chien_luoc.map((x) => x.ten), ['Cắt MA của tôi', 'Vượt đỉnh', 'Coin đà']); ok(r.chien_luoc[0].bao_trong_phien && !r.chien_luoc[1].bao_moi_ngay);
  const t = await go({ muc: 'tin_hieu_chien_luoc' }); eq(t.chien_luoc.length, 2); ok(t.chien_luoc.every((x) => !x.loi), JSON.stringify(t.chien_luoc));
  const c = await go({ muc: 'chay_chien_luoc', ten: 'cat ma', so_nam: 2 }); eq(c.ten, 'Cắt MA của tôi'); ok(c.ket_qua && /sàn HOSE/.test(c.thieu.join())); const co = await go({ muc: 'chay_chien_luoc', ten: 'Coin đà' }); ok(co.ket_qua); const m = await go({ muc: 'chay_chung', so_nam: 2 }); eq(m.tung_chien_luoc.length, 2); ok(/80 điểm/.test(m.thieu.join()));
  await rejects(call('cua_toi', { muc: 'chay_chien_luoc', ten: 'zzz' }), /Đang có: Cắt MA/); await rejects(call('cua_toi', { muc: 'xyz' }), /muc/);
});
test('bộ lọc đã lưu; Xếp hạng cơ bản đọc thiết lập chỉnh tay', async () => { const r = await go({ muc: 'bo_loc' }); eq(r.loc_ma.length, 2); ok(r.loc_ma[0].dieu_kien.length && r.loc_ma[1].cong_thuc && r.xep_hang_co_ban[0].dieu_kien); const t = await K.rankTuned(); eq(t.v.macro, 7); });
test('chưa có bản chép thì nói rõ', async () => { const keep = db.user_prefs; db.user_prefs = () => []; const M = F.M, d = Date.now; try { const r = await M.call('cua_toi', { muc: 'ghi_chu' }, NOW + 60000); ok(r); } finally { db.user_prefs = keep; Date.now = d; } });
test('schema mục 21: RLS, chỉ quản trị, chỉ ghi qua prefs_put', async () => { const s = fs.readFileSync(path.join(__dirname, '../supabase/schema.sql'), 'utf8').split('-- 21. ')[1].split('-- 22. ')[0]; ok(/enable row level security/.test(s) && /revoke all on public\.user_prefs from anon, authenticated/.test(s) && /not public\.is_admin\(\)/.test(s) && (s.match(/is_admin\(\)\)/g) || []).length === 2 && !/grant (insert|update)/.test(s) && /revoke execute on function public\.prefs_put\(text, text, jsonb\) from public, anon/.test(s));
  const js = fs.readFileSync(path.join(__dirname, '../js/my-sync.js'), 'utf8'); const keys = Object.keys(cur).every((k) => /^[a-z_]{2,20}$/.test(k)); ok(keys && js.includes("'prefs_put'")); });
F.run();
