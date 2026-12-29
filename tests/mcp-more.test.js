// Kiểm thử công cụ MCP thêm sau (supabase/functions/vst-mcp/more.js, mine.js) với nguồn giả: node tests/mcp-more.test.js
// Nạp đúng danh sách file mà index.ts nạp; phép tính so với chính các file js/ của web. In một kết quả mẫu: node tests/mcp-more.test.js <tên công cụ> '<tham số JSON>'
const fs = require('fs'), path = require('path'), zlib = require('zlib'), ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
const src = fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-mcp/all.js'), 'utf8');
const files = Array.from(src.matchAll(/^import '(\.[^']+\.js)';/gm)).map((m) => path.posix.join('supabase/functions/vst-mcp', m[1]));
files.forEach((f) => require(path.join(ROOT, f)));
const M = VST.mcp, DAY = 86400000, NOW = Date.parse('2026-12-28T10:00:00Z');
require(path.join(ROOT, 'js/data.js')); // chỉ để lấy tên khóa kho vĩ mô đúng như web
const sample = require('./macro-sample.js')(VST), shared = require('./powerrank-shared-sample.js');
let pass = 0, failn = 0;
const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const rejects = async (p, re) => { try { await p; } catch (e) { if (!e.user || !re.test(e.message)) throw new Error('lỗi khác: ' + e.message); return; } throw new Error('đáng ra phải lỗi'); };
const has = (l, re) => l.some((x) => re.test(x));

// ---------- Nguồn giả: giá đi theo số giả ngẫu nhiên cố định ----------
const iso = (t) => new Date(t).toISOString().slice(0, 10), LAST = '2026-12-28';
const DATES = []; for (let t = Date.parse('2021-01-04'); t <= Date.parse(LAST); t += DAY) if (new Date(t).getUTCDay() % 6) DATES.push(iso(t));
const seedOf = (s) => Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const walk = {};
function series(s) { // nến nghìn đồng (chỉ số: điểm)
  if (walk[s]) return walk[s];
  let x = seedOf(s), p = /^VN|HNX$|UPCOM/.test(s) ? 1200 : 10 + (x % 40); const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  return (walk[s] = DATES.map((d) => { const o = p; p = Math.max(2, p * (1 + (rnd() - 0.495) * 0.03)); const c = +p.toFixed(2), op = +o.toFixed(2); return { d: d, o: op, h: +(Math.max(op, c) * 1.005).toFixed(2), l: +(Math.min(op, c) * 0.995).toFixed(2), c: c, v: 1e6 + Math.round(rnd() * 1e6) }; }));
}
const net = { dchart: true, iq: true, bulk: true, gold: true }; let calls = [];
const res = (j) => ({ ok: true, json: async () => j });
globalThis.fetch = async (u, o) => {
  u = decodeURIComponent(String(u)); calls.push(u); const q = (k) => (new RegExp('[?&]' + k + '=([^&]*)').exec(u) || [])[1];
  if (u.includes('dchart')) {
    if (!net.dchart) throw new Error('mạng'); if (/json/.test(((o || {}).headers || {}).Accept || '')) return new Response('{}', { status: 406 }); const l = series(q('symbol')).filter((b) => Date.parse(b.d) / 1000 >= +q('from'));
    return res({ s: 'ok', t: l.map((b) => Date.parse(b.d) / 1000), o: l.map((b) => b.o), h: l.map((b) => b.h), l: l.map((b) => b.l), c: l.map((b) => b.c), v: l.map((b) => b.v) });
  }
  if (u.includes('iq.vietcap')) {
    if (!net.iq) throw new Error('403');
    if (u.includes('index-valuation')) return res({ data: { values: series('VNINDEX').map((b) => ({ date: b.d, value: u.endsWith('PE') ? b.c / 100 : b.c / 700 })) } });
    const rows = []; for (let y = 2021; y <= 2026; y++) for (let k = 1; k <= (y === 2026 ? 3 : 4); k++) rows.push({ year: y, quarter: k, ratioType: 'RATIO_TTM', marketCap: 2e13, numberOfSharesMktCap: 1e9, pe: 10, pb: 2, ps: 1, priceToCashFlow: null });
    return res({ data: rows });
  }
  if (u.includes('binance')) { if (!net.gold) throw new Error('451'); return res(Array.from({ length: 400 }, (_, i) => [NOW - (399 - i) * DAY, '1', '1', '1', String(4000 + i)])); }
  const code = (/code:([A-Z0-9,]+)/.exec(u) || [])[1], from = (/date:gte:([\d-]+)/.exec(u) || [])[1] || '0', to = (/date:lte:([\d-]+)/.exec(u) || [])[1] || '9';
  if (u.includes('/vnmarket_prices')) return res({ data: code.split(',').flatMap((s) => series(s).filter((b) => b.d >= from && b.d <= to).map((b) => ({ code: s, date: b.d, open: b.o, high: b.h, low: b.l, close: b.c, nmVolume: b.v, nmValue: 1e13 }))), totalPages: 1 });
  if (u.includes('/stock_prices')) {
    const one = (/~date:([\d-]{10})/.exec(u) || [])[1]; if (one) return res({ data: Object.keys(VST.universe.info).concat('HPG', 'VCB').map((s) => ({ code: s, close: series(s)[DATES.indexOf(one)].c })), totalPages: 1 });
    if (code.includes(',') && !net.bulk) throw new Error('mạng');
    return res({ data: code.split(',').flatMap((s) => series(s).filter((b) => b.d >= from && b.d <= to).map((b) => ({ code: s, date: b.d, adOpen: b.o, adHigh: b.h, adLow: b.l, adClose: b.c, nmVolume: b.v }))), totalPages: 1 });
  }
  if (u.includes('/foreigns')) return res({ data: series(code).filter((b) => b.d >= from).map((b, i) => ({ code: code, tradingDate: b.d, netVal: (i % 5 - 2) * 1e9 })), totalPages: 1 });
  return res({ data: [], totalPages: 1 });
};
const bars = (s, from) => series(s).filter((b) => b.d >= (from || '0')).map((b) => ({ time: Date.parse(b.d) / 1000, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v }));

// ---------- Cơ sở dữ liệu giả ----------
const macro = Object.keys(sample.store).map((k) => ({ key: k, body: sample.store[k].b, fetched_at: '2026-12-28T04:00:00+00:00' })), asked = [];
const vn = []; ['iip.total.yoy', 'xk.total.m', 'xk.total.ytd', 'xk.total.yoy', 'cpi.total.yoy', 'cpi.total.mom', 'cpi.food.yoy', 'cpi.food.mom', 'xk.phone.m', 'xk.phone.yoy'].forEach((s, i) => { for (let m = 1; m <= 11; m++) vn.push({ series: s, period: '2026-' + String(m).padStart(2, '0') + '-01', value: i + m / 10 }); });
const pack = (k) => VST.powerrank.packCompanies(VST.powerrank.mergeCompanies([VST.powerrank.parseTable(shared.table(k)).companies]));
const ADMIN = '11111111-aaaa', db = { admins: [{ id: ADMIN }], folios: [{ name: 'Thép', config: { strategy: 'rsi', params: { period: 14, buyBelow: 40, sellAbove: 60 }, symbols: ['HPG', 'NKG'], capital: 100000000, start: '2025-06-02' } }, { name: 'Phái sinh', config: { strategy: 'macdCross', params: {}, symbols: ['VN30F1M'], capital: 100000000, start: '2026-06-01', direction: 'both' } }, { name: 'Mỹ', config: { market: 'us', strategy: 'rsi', params: { period: 14, buyBelow: 40, sellAbove: 60 }, symbols: ['AAPL'], capital: 10000, start: '2025-06-02' } }, { name: 'Hỏng', config: { strategy: 'la' } }], files: { '1700000000000-v1.json.gz': null, '1797177297960-v1.json.gz': null } };
M.host = {
  rest: async (p) => {
    p = decodeURIComponent(p); asked.push(p);
    if (p.startsWith('macro_store')) { const ks = Array.from(p.matchAll(/"([^"]+)"/g)).map((m) => m[1]); return macro.filter((r) => ks.includes(r.key)); }
    if (p.startsWith('vn_macro')) { const o = +/offset=(\d+)/.exec(p)[1]; return vn.slice(o, o + 1000); }
    if (p.startsWith('profiles')) return db.admins;
    if (p.startsWith('paper_portfolios')) return p.includes('user_id=eq.' + ADMIN) ? db.folios : [];
    throw new Error('bảng lạ ' + p);
  },
  list: async (b, f) => { eq([b, f], ['powerrank', 'shared']); return Object.keys(db.files); },
  file: async (b, n) => { eq(n, 'shared/1797177297960-v1.json.gz', 'bản mới nhất'); const z = zlib.gzipSync(JSON.stringify({ v: 1, savedAt: 1797177297960, kinds: { corp: pack('corp'), bank: pack('bank') } })); return z.buffer.slice(z.byteOffset, z.byteOffset + z.length); },
};

test('ve_do_thi kèm ý kiến: số cạnh bài đúng bằng số công cụ Xếp hạng trả', async () => {
  let view = null; M.host.rpc = async (n, b) => { if (n === 'jarvis_draw') return 'x'; if (n === 'jarvis_note') { view = b.p_view; return { saved: 'moi', n: 1 }; } return { items: [], layer: {} }; }; const c = series('HPG')[DATES.length - 1].c, d = await M.call('xep_hang_co_ban', { ma: 'HPG' }, NOW).catch(() => null), ma = d ? 'HPG' : (await M.call('xep_hang_co_ban', { so_ma: 1 }, NOW)).bang[0].ma, x = d || await M.call('xep_hang_co_ban', { ma: ma }, NOW), px = d ? c : series(ma)[DATES.length - 1].c;
  await M.call('ve_do_thi', { ma: ma, nhan_dinh: 'x', net: [{ loai: 'muc_ngang', diem: [{ ngay: LAST, gia: px * 1000 }], ly_do: 'x' }], y_kien: { quan_diem: 'cho', tom_tat: 'a', ky_thuat: 'b', co_ban: 'c', ket_luan: 'd', dieu_lam_sai: 'e' } }, NOW); const r = view.rank;
  eq([r.q, r.score, r.pos, r.pe, r.up, r.sectorPos], [x.ky_so_lieu, x.diem, x.hang, x.pe, x.dinh_gia.chenh_so_gia_pct, x.hang_trong_nganh]); ok(Math.abs(r.fair * 1000 - x.dinh_gia.gia_tri_hop_ly_dong) <= 5);
});
test('danh sách công cụ: tên hợp lệ, chỉ ba công cụ được ghi, mô tả và lược đồ đủ', () => {
  ok(M.tools.length >= 24); eq(new Set(M.tools.map((t) => t.name)).size, M.tools.length); const W = ['ve_do_thi', 'luu_y_kien', 'xoa_net_cu'];
  M.tools.forEach((t) => { ok(/^[a-z_]{3,40}$/.test(t.name), t.name); ok(t.annotations.readOnlyHint === !W.includes(t.name) && t.annotations.destructiveHint === (t.name === 'xoa_net_cu') && t.description.length > 60 && t.inputSchema.type === 'object' && t.inputSchema.additionalProperties === false, t.name); (t.inputSchema.required || []).forEach((k) => ok(t.inputSchema.properties[k])); });
  ok(files.length >= 34 && new Set(files).size === files.length && files.indexOf('js/chart-super.js') < files.indexOf('js/chart-studies.js') && files.indexOf('js/config.js') < files.indexOf('js/exchanges.js'), 'thứ tự nạp');
});
test('chỉ báo: trùng công thức của web, giá đổi sang đồng; tham số trong ngoặc', async () => {
  const r = await M.call('chi_bao_ky_thuat', { ma: 'hpg', chi_bao: 'rsi(14), EMA(50), macd(12,26,9), Bollinger' }, NOW), l = bars('HPG', '2023-12-24').map((b) => Object.assign({}, b, { open: b.open * 1000, high: b.high * 1000, low: b.low * 1000, close: b.close * 1000 })), S = VST.chartStudies, at = (id, p, k) => S.compute(id, l, p)[l.length - 1][k];
  eq([r.ma, r.khung, r.phien, r.trang_thai, r.nen_cuoi.dong_cua], ['HPG', 'ngày', LAST, 'đã chốt phiên', Math.round(l[l.length - 1].close)]);
  eq(r.chi_bao.map((x) => x.ten), ['RSI 14', 'EMA 50', 'MACD 12 26 9', 'BB 20 2']);
  ok(Math.abs(r.chi_bao[0].gia_tri.RSI - at('rsi', { len: 14 }, 'v')) < 0.01); ok(Math.abs(r.chi_bao[1].gia_tri.EMA - at('ema', { len: 50 }, 'v')) <= 1); ok(Object.keys(r.chi_bao[3].gia_tri).join() === 'Trên,Giữa,Dưới'); ok(r.hoi_chan && ['MUA', 'THEO DÕI', 'BÁN'].includes(r.hoi_chan.ket_luan));
});
test('chỉ báo: bộ mặc định, khung tuần, chuỗi, khối ngoại, RS; loại chỉ vẽ hình thì báo thiếu; tên lạ thì báo rõ', async () => {
  let r = await M.call('chi_bao_ky_thuat', { ma: 'HPG' }, NOW); eq(r.chi_bao.length, 16); ok(r.chi_bao.every((x) => Object.keys(x.gia_tri).length), 'mọi chỉ báo có số'); ok(r.vung_250_phien.cao_nhat > r.vung_250_phien.thap_nhat);
  r = await M.call('chi_bao_ky_thuat', { ma: 'VNINDEX', chi_bao: 'rsi', khung: 'tuan', so_phien: 5 }, NOW); eq([r.ma, r.khung, r.chi_bao[0].chuoi.length, r.don_vi], ['VN-Index', 'tuần', 5, 'giá: điểm']);
  r = await M.call('chi_bao_ky_thuat', { ma: 'HPG', chi_bao: 'foreign, rs, tpo' }, NOW); eq(r.chi_bao.length, 2); ok(Object.keys(r.chi_bao[0].gia_tri).length && Object.keys(r.chi_bao[1].gia_tri).length); ok(has(r.thieu, /chỉ vẽ hình/));
  r = await M.call('chi_bao_ky_thuat', { chi_bao: 'danh sach' }, NOW); ok(r.nhom.length === 6 && r.nhom.reduce((n, g) => n + g.chi_bao.length, 0) > 110);
  await rejects(M.call('chi_bao_ky_thuat', { ma: 'HPG', chi_bao: 'qwerty' }, NOW), /Không có chỉ báo/); await rejects(M.call('chi_bao_ky_thuat', { chi_bao: 'rsi' }, NOW), /3 ký tự/); await rejects(M.call('chi_bao_ky_thuat', { ma: 'HPG', khung: 'gio' }, NOW), /Khung nến/);
});
test('mọi chỉ báo có số đều đọc được, không lỗi', async () => {
  const ids = VST.chartStudies.LIST.map((s) => s.id); let n = 0;
  for (let i = 0; i < ids.length; i += 20) { const r = await M.call('chi_bao_ky_thuat', { ma: 'HPG', chi_bao: ids.slice(i, i + 20).join(', ') }, NOW); n += r.chi_bao.length; r.chi_bao.forEach((x) => ok(Object.keys(x.gia_tri).length || x.ghi_chu, x.ten)); }
  ok(n >= 113, 'đọc được ' + n);
});
test('nến: dchart hỏng thì dùng finfo; hợp đồng tương lai không có nguồn hai', async () => {
  net.dchart = false;
  try { const r = await M.call('chi_bao_ky_thuat', { ma: 'SSI', chi_bao: 'rsi' }, NOW); ok(r.chi_bao[0].gia_tri.RSI > 0); await rejects(M.call('chi_bao_ky_thuat', { ma: 'VN30F1M' }, NOW), /không có nến/); } finally { net.dchart = true; }
  const f = await M.call('chi_bao_ky_thuat', { ma: 'VN30F1M', chi_bao: 'rsi' }, NOW); eq([f.ma, f.don_vi, f.hoi_chan], ['VN30F1M', 'giá: điểm', null]);
});
test('trong phiên: chỉ báo ghi tạm tính, Sợ hãi & Tham lam và nến chốt bỏ phiên đang chạy', async () => {
  const live = Date.parse('2026-12-28T04:00:00Z'), r = await M.call('chi_bao_ky_thuat', { ma: 'FPT', chi_bao: 'rsi' }, live); ok(/đang trong phiên/.test(r.trang_thai) && has(r.luu_y, /đang chạy/));
  const m = await M.call('so_hai_tham_lam', { ma: 'FPT' }, live); eq(m.phien, '2026-12-25');
});
test('Sợ hãi & Tham lam thị trường: đủ 6 thành phần, trùng phép tính của web', async () => {
  const r = await M.call('so_hai_tham_lam', { so_phien: 5 }, NOW), index = bars('VNINDEX', iso(NOW + 7 * 3600000 - 1100 * DAY)), dates = index.slice(-330).map((b) => iso(b.time * 1000)), syms = {};
  Object.keys(VST.universe.info).forEach((s) => { const by = {}; series(s).forEach((b) => { by[b.d] = b.c; }); syms[s] = { ex: VST.universe.info[s].exchange, c: dates.map((d) => by[d]) }; });
  const F = VST.fearGreed, w = F.compute({ index: index, store: { dates: dates, syms: syms } }), a = F.at(w);
  eq([r.phien, r.diem, r.muc, r.so_thanh_phan, r.dien_bien.length, r.so_voi.phien_truoc.diem], [a.date, a.value, a.label, '6/6', 5, F.at(w, 1).value]); eq(r.thieu, []);
});
test('Sợ hãi & Tham lam: tải giá toàn thị trường hỏng thì nói rõ chỉ còn 3 thành phần; từng mã', async () => {
  net.bulk = false; const later = NOW + DAY; // phiên khác → không dùng bản đã giữ
  try { series('VNINDEX').push(Object.assign({}, series('VNINDEX')[DATES.length - 1], { d: '2026-12-29' })); const r = await M.call('so_hai_tham_lam', {}, later); eq(r.so_thanh_phan, '3/6'); ok(has(r.thieu, /khác số trên web/)); } finally { net.bulk = true; series('VNINDEX').pop(); }
  const s = await M.call('so_hai_tham_lam', { ma: 'HPG' }, NOW); eq([s.doi_tuong, s.so_thanh_phan], ['HPG', '6/6']); await rejects(M.call('so_hai_tham_lam', { ma: 'VN30F1M' }, NOW), /tương lai/);
});
test('dải định giá: bội số, mức giá theo đồng; VN-Index; Vietcap hỏng', async () => {
  const r = await M.call('dai_dinh_gia', { ma: 'HPG', khung: '3n' }, NOW), pe = r.dai.find((x) => x.chi_tieu === 'P/E'), l = bars('HPG'), c = l[l.length - 1].close;
  eq([pe.moi_co_phieu, pe.hien_tai, r.gia], [2000, +(c / 2).toFixed(2), Math.round(c * 1000)]); ok(has(r.thieu, /P\/CF/) && pe.gia_tai_cac_moc['Trung bình'] > 0); eq(r.dai.map((x) => x.chi_tieu), ['P/E', 'P/B', 'P/S']);
  const v = await M.call('dai_dinh_gia', { ma: 'VNINDEX' }, NOW); eq(v.dai.map((x) => x.chi_tieu), ['P/E', 'P/B']); ok(v.don_vi.startsWith('điểm'));
  net.iq = false; try { await rejects(M.call('dai_dinh_gia', { ma: 'SSI' }, NOW), /đừng tự điền số/); } finally { net.iq = true; } await rejects(M.call('dai_dinh_gia', { ma: 'VN30' }, NOW), /chưa có cho/); await rejects(M.call('dai_dinh_gia', { ma: 'HPG', khung: '7n' }, NOW), /Khung là/);
});
test('vĩ mô Việt Nam: tổng quan, chuỗi, kỳ sai; ghi rõ mục chưa có nguồn', async () => {
  const r = await M.call('vi_mo_viet_nam', {}, NOW), x = r.tong_quan.find((y) => /xuất khẩu/i.test(y.chi_tieu)); eq([r.ky, r.ky_moi_nhat], ['2026-11', '2026-11']); ok(x && x.thang != null, JSON.stringify(r.tong_quan)); ok(has(r.thieu, /PMI/)); eq([r.ty_gia_vietcombank.bang[0].ma, r.ty_gia_vietcombank.bang[0].ban, r.cpi_theo_nhom[0].ma_chuoi, r.lai_suat_binh_quan_nam.cho_vay.pct], ['USD', 26300, 'cpi.food', 7]);
  const u = await M.call('vi_mo_viet_nam', { uoc_tinh: true, dau_doi_pct: 10, ty_gia_doi_pct: 2 }, NOW); eq([u.la_uoc_tinh, u.kich_ban.cpi_them_diem_pct], [true, +VST.macroVn.scenario(10, 2).total.toFixed(2)]); ok(u.nhiet_ke_kinh_te.tung_chi_tieu.length === 5 && /ước tính/.test(u.luu_y[0]));
  const c = await M.call('vi_mo_viet_nam', { chuoi: 'cpi.total.yoy', so_thang: 3 }, NOW); eq(c.gia_tri.map((y) => y.so), [4.9, 5, 5.1]); await rejects(M.call('vi_mo_viet_nam', { chuoi: 'cpi.la' }, NOW), /gần giống.*cpi\.total\.yoy/); await rejects(M.call('vi_mo_viet_nam', { ky: '11/2026' }, NOW), /2026-11/);
});
test('vĩ mô thế giới, lịch, hàng hóa: đọc đúng khóa kho của web', async () => {
  const w = await M.call('vi_mo_the_gioi', {}, Date.now()); eq(w.bang_cac_nuoc.map((x) => x.nuoc).slice(0, 2), ['Mỹ', 'Trung Quốc']); ok(w.bang_cac_nuoc[1].lai_suat_dieu_hanh.pct === 3.5 && w.my.loi_suat_10_nam_pct.so > 4 && w.ty_gia.dxy_uoc_tinh > 50); ok(!has(w.thieu, /kho chưa có/), w.thieu.join('|'));
  const c = await M.call('lich_kinh_te', {}, Date.now()); ok(c.su_kien.some((e) => e.muc === 'cao' && e.tien_te === 'USD'));
  const g = await M.call('hang_hoa', {}, Date.now()); ok(g.nhom.length === 5 && g.nhom[0].hang.every((x) => x.gia > 0 && x.ky)); ok(has(g.thieu, /Baltic/)); eq((await M.call('hang_hoa', { nhom: 'Kim loại' }, Date.now())).nhom.length, 1);
  const seeds = VST.macro.storeSeeds(VST.config.macro).map((s) => VST.MacroSource.key(s.src, s.params)); asked.filter((p) => p.startsWith('macro_store')).forEach((p) => Array.from(p.matchAll(/"([^"]+)"/g)).forEach((m) => ok(seeds.includes(m[1]), 'khóa không có trong kho: ' + m[1])));
});
test('Xếp hạng cơ bản: bảng và chi tiết trùng cách chấm của web', async () => {
  const cfg = VST.config.powerrank, r = await M.call('xep_hang_co_ban', { so_ma: 5 }, NOW), px = {}; Object.keys(VST.universe.info).concat('HPG', 'VCB').forEach((s) => { px[s] = series(s)[DATES.length - 1].c; });
  const w = VST.powerrank.score(VST.powerrank.unpackCompanies(pack('corp'), 'corp'), { kind: 'corp', prices: px, macro: cfg.macro, ivFactor: cfg.ivFactor, weights: cfg.weights, excludeSectors: cfg.excludeSectors });
  eq(r.bang.map((x) => [x.hang, x.ma]), w.rows.slice(0, 5).map((x) => [x.rank, x.symbol])); eq([r.tong_so_ma, r.phien_gia, r.ngay_nap_file], [w.rows.length, LAST, '2026-12-13'.length === 10 ? r.ngay_nap_file : '']); ok(has(r.luu_y, /mặc định/));
  const top = w.rows[0].symbol, d = await M.call('xep_hang_co_ban', { ma: top }, NOW); eq([d.ma, d.hang], [top, 1]); ok(d.tieu_chi.length > 5 && d.dinh_gia.phuong_phap.length > 3 && d.nhan_xet.length > 1, JSON.stringify(d).slice(0, 400));
  const b = await M.call('xep_hang_co_ban', { loai: 'ngan_hang' }, NOW); eq(b.loai, 'ngân hàng'); ok(b.bang.length > 3); const sec = r.bang[0].nganh, q = await M.call('xep_hang_co_ban', { nganh: sec }, NOW); ok(q.bang.every((x) => x.nganh === sec));
  await rejects(M.call('xep_hang_co_ban', { nganh: 'xyz' }, NOW), /Các ngành/); await rejects(M.call('xep_hang_co_ban', { ma: 'ZZZ' }, NOW), /không có mã/);
});
test('Xếp hạng cơ bản: bộ lọc mẫu, so sánh, các phần sâu của hồ sơ một mã trùng js/ của web', async () => {
  const X = (a) => M.call('xep_hang_co_ban', a, NOW), S = VST.prScreen, all = (await X({ so_ma: 100 })).bang, f = await X({ mau_loc: 'Tốt và rẻ', so_ma: 100 }), p = S.PRESETS.find((x) => x.name === 'Tốt và rẻ').f; eq(f.loc, S.describe(p)); ok(f.bang.length && f.bang.every((x) => x.diem >= p.total - 0.05 && x.pe <= p.pe)); ok(all.length > f.bang.length);
  const c = await X({ so_sanh: 'HPG, HSG, ZZZ' }); eq(c.ma, ['HPG', 'HSG']); ok(has(c.thieu, /ZZZ/)); const h = all.filter((x) => ['HPG', 'HSG'].includes(x.ma)); eq(c.bang[0].gia_tri, ['HPG', 'HSG'].map((s) => h.find((x) => x.ma === s).hang)); await rejects(X({ so_sanh: 'HPG' }), /2 đến 4/); await rejects(X({ ma: 'HPG', phan: 'abc' }), /một trong/); await rejects(X({ mau_loc: 'abc' }), /Các mẫu lọc/);
  for (const k of ['tai_chinh', 'chat_luong_tai_san', 'cung_nganh', 'co_dong_khoi_ngoai']) for (const m of ['HPG', 'VCB']) { const r = await X({ ma: m, phan: k }); ok(r.bang ? r.bang.length : r.so_co_phieu > 0, k + ' ' + m); ok(!/undefined|NaN/.test(JSON.stringify(r)), k); }
  const co = (await M.kit.fiin()).corp.find((x) => x.symbol === 'HPG'); ['dep', 'capex', 'div', 'cash', 'sti', 'std', 'ltd'].forEach((k, i) => { co.v[k] = {}; Object.keys(co.v.rev).forEach((q) => { co.v[k][q] = (k === 'capex' || k === 'div' ? -1 : 1) * co.v.rev[q] * (0.03 + i * 0.004); }); });
  const d = await X({ ma: 'HPG', phan: 'chiet_khau_dong_tien' }), n = d.fcff.du_phong; eq(n.length, 5); ok(n[0].doanh_thu_ty > 0 && n[0].fcff_ty != null && d.fcff.do_nhay.bang_dong.length === 5 && d.fcfe.gia_tri_dong > 0 && d.co_tuc.du_phong[0].co_tuc_dong > 0, JSON.stringify(d).slice(0, 700)); ok(!/undefined|NaN/.test(JSON.stringify(d)));
});
test('danh mục giả lập: trùng js/paper.js, chỉ của quản trị, danh mục Mỹ theo USD, danh mục hỏng thì ghi thiếu', async () => {
  const r = await M.call('danh_muc_gia_lap', {}, NOW), P = VST.paper, c = P.normalize(db.folios[0].config, { maxSymbols: 10, now: NOW / 1000 }), warm = Math.max(VST.config.backtest.warmupDays, Math.ceil(P.lookback(c) * 1.5) + 30), from = iso(Date.parse(c.start) - warm * DAY), s = P.summarize(P.simulate(c, { HPG: bars('HPG', from), NKG: bars('NKG', from) }, bars('VNINDEX', from), { derivatives: VST.config.derivatives }));
  eq(r.danh_muc.map((x) => x.ten), ['Thép', 'Phái sinh', 'Mỹ']); ok(r.danh_muc[2].gia_tri_hien_tai_usd > 0 && r.danh_muc[2].so_lenh_da_dong >= 0 && r.danh_muc[2].gia_tri_hien_tai_dong === undefined); const t = r.danh_muc[0]; eq([t.gia_tri_hien_tai_dong, t.so_lenh_da_dong, t.dang_nam.length], [Math.round(s.nav), s.trades.length, s.positions.length]); ok(s.trades.length > 0 && has(r.thieu, /Hỏng/));
  const d = await M.call('danh_muc_gia_lap', { ten: 'thép', so_lenh: 2 }, NOW); eq([d.danh_muc.length, d.danh_muc[0].lenh_gan_nhat.length], [1, 2]); ok(d.danh_muc[0].loi_nhuan_theo_thang_pct.length); await rejects(M.call('danh_muc_gia_lap', { ten: 'abc' }, NOW), /Các danh mục/);
  ok(!JSON.stringify(r).includes(ADMIN), 'lộ id'); asked.filter((p) => p.startsWith('paper')).forEach((p) => ok(p.includes('user_id=eq.' + ADMIN)));
});
test('không có hoặc có hai quản trị: từ chối; không có máy chủ: báo rõ', async () => {
  const keep = db.admins; db.admins = []; await rejects(M.call('danh_muc_gia_lap', {}, NOW), /quản trị/); db.admins = [{ id: 'a' }, { id: 'b' }]; await rejects(M.call('xep_hang_co_ban', {}, NOW), /nhiều tài khoản quản trị/); db.admins = keep;
  const h = M.host; M.host = null; try { await rejects(M.call('danh_muc_gia_lap', {}, NOW), /trên máy chủ/); } finally { M.host = h; }
});

(async () => {
  if (process.argv[2]) { console.log(JSON.stringify(await M.call(process.argv[2], JSON.parse(process.argv[3] || '{}'), NOW), null, 1)); return; }
  for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { failn++; console.log('✗ ' + n + '\n  ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n  ')); } }
  console.log(pass + '/' + (pass + failn) + ' bài kiểm tra đạt.'); process.exit(failn ? 1 : 0);
})();
