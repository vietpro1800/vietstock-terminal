// Kiểm thử đọc giá từ ngày lên sàn qua máy chủ MCP (K.full ở more.js, doc_nen, ve_do_thi ở draw.js, phan_tich_ma ở lab.js) với nguồn giả: node tests/mcp-deep.test.js
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
const src = fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-mcp/all.js'), 'utf8');
Array.from(src.matchAll(/^import '(\.[^']+\.js)';/gm)).forEach((m) => require(path.join(ROOT, 'supabase/functions/vst-mcp', m[1])));
const M = VST.mcp, K = M.kit, DAY = 86400000, NOW = Date.parse('2026-12-28T10:00:00Z'), LAST = Date.parse('2026-12-28');
let pass = 0, failn = 0; const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const rejects = async (p, re) => { try { await p; } catch (e) { if (!e.user || !re.test(e.message)) throw new Error('lỗi khác: ' + e.message); return; } throw new Error('đáng ra phải lỗi ' + re); };
const iso = (t) => new Date(t).toISOString().slice(0, 10);
// Giá thật dùng chung: tăng dần từ 0,4 nghìn đồng năm 2000, có sóng ngắn 120 phiên và sóng dài 940 phiên.
const ALL = []; for (let t = Date.parse('2000-07-28'); t <= LAST; t += DAY) if (new Date(t).getUTCDay() % 6) { const i = ALL.length, p = 0.4 * Math.exp(i * 0.0006) * (1 + 0.15 * Math.sin(i / 19) + 0.3 * Math.sin(i / 150)); ALL.push({ t: t, o: p, h: p * 1.01, l: p * 0.99, c: p * 1.002, v: 1000 + i % 7 }); }
const cut = (a, z) => ALL.filter((b) => b.t >= Date.parse(a) && (!z || b.t <= Date.parse(z)));
const mul = (l, k) => l.map((b) => ({ t: b.t, o: b.o * k, h: b.h * k, l: b.l * k, c: b.c * k, v: b.v }));
const SPLIT = '2010-05-12';
const VND = { REE: cut('2013-01-02'), HPG: cut('2013-01-02'), MWG: cut('2014-07-14'), SDT: cut('2013-01-02'), ACB: cut('2013-01-02'), PVD: cut('2013-01-02'), VNINDEX: mul(cut('2017-08-24'), 100) };
const VPS = { REE: ALL, HPG: mul(cut('2007-11-15'), 1 / 0.735).map((b) => (b.t < Date.parse(SPLIT) ? mul([b], 2)[0] : b)), MWG: cut('2014-07-14'), SDT: cut('2006-01-02', '2011-06-30').concat(cut('2013-01-02')), ACB: cut('2006-11-21'), PVD: cut('2006-12-05'), VNINDEX: mul(ALL, 100) };
const net = { vps: true }, asked = []; const res = (j) => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => j, text: async () => JSON.stringify(j) });
const tv = (l) => ({ s: 'ok', t: l.map((b) => b.t / 1000), o: l.map((b) => b.o), h: l.map((b) => b.h), l: l.map((b) => b.l), c: l.map((b) => b.c), v: l.map((b) => b.v) });
globalThis.fetch = async (u) => {
  u = decodeURIComponent(String(u)); const q = (k) => (new RegExp('[?&]' + k + '=([^&]*)').exec(u) || [])[1], s = q('symbol');
  if (u.includes('histdatafeed.vps')) { asked.push(s); if (!net.vps) throw new TypeError('fetch failed'); return res(tv((VPS[s] || []).filter((b) => b.t / 1000 <= +q('to')))); }
  if (u.includes('dchart')) return res(tv((VND[s] || []).filter((b) => b.t / 1000 >= +q('from'))));
  if (u.includes('binance')) return res(ALL.filter((b) => b.t >= Math.max(+q('startTime'), Date.parse('2017-08-17'))).slice(0, 1000).map((b) => [b.t, '' + b.o, '' + b.h, '' + b.l, '' + b.c, '' + b.v]));
  return res({ data: [], totalPages: 1 });
};
const db = { layer: {} };
M.host = { rest: async () => [], rpc: async (n, b) => { if (n === 'jarvis_draw') { db.layer = b.p_layer; return 'x'; } if (n === 'jarvis_read') return { items: [], state: {}, trash: [] }; if (n === 'jarvis_notes') return { total: 0, notes: [] }; return 'ok'; }, sign: async () => 'k' };
const call = (n, a) => M.call(n, a, NOW), at = (r, d) => r.nen.find((x) => x[0] === d), truth = (d) => ALL.find((b) => iso(b.t) === d);

test('không nói khoảng nào: 130 nến ngày gần nhất như trước, không gọi nguồn giá cũ', async () => {
  const r = await call('doc_nen', { ma: 'REE' }); eq([r.nen.length, r.khung, r.nen_cuoi, r.khoang, r.gia_cu, asked.length], [130, 'ngày', '2026-12-28', undefined, undefined, 0]);
});
test('1 năm, 3 năm: đúng khoảng, tự chọn khung, vẫn không gọi nguồn giá cũ', async () => {
  let r = await call('doc_nen', { ma: 'REE', so_nam: 1 }); eq([r.khung, r.khoang.tu, r.khoang.den, r.gia_cu], ['ngày', '2025-12-29', '2026-12-28', undefined]); ok(r.nen.length > 250 && r.nen.length < 265, r.nen.length);
  r = await call('doc_nen', { ma: 'REE', so_nam: 3 }); eq(r.khung, 'tuần'); ok(r.nen.length > 150 && r.nen.length < 160, r.nen.length); ok(r.luu_y.some((x) => /tự chọn nến tuần/.test(x)));
  r = await call('doc_nen', { ma: 'REE', so_nam: 3, khung: 'ngay' }); ok(r.nen.length > 770 && r.nen.length <= 800, r.nen.length); eq([asked.length, r.thieu], [0, []]);
});
test('từ lúc lên sàn: tháng, đủ từ phiên đầu, ghi nguồn cũ; đỉnh đáy trải cả đoạn', async () => {
  const r = await call('doc_nen', { ma: 'REE', tu_len_san: true }); eq([r.khung, r.nen.length, r.khoang.tu, r.khoang.gia_som_nhat_dang_co, r.gia_cu.truoc_ngay, r.thieu], ['tháng', 318, '2000-07-28', '2000-07-28', '2013-01-02', []]);
  ok(/VPS/.test(r.gia_cu.nguon) && /VPS/.test(r.nguon) && /không có đợt/.test(r.gia_cu.uoc_tinh)); ok(r.dinh_day.length > 8 && r.dinh_day.length <= 30 && r.dinh_day[0].ngay < '2004', r.dinh_day.length + ' ' + r.dinh_day[0].ngay);
  ok(Math.abs(r.nen[0][4] - 400) < 30 && r.nen.slice(0, 12).some((b) => b[4] % 1 !== 0), 'giá dưới 1.000 đồng giữ một số lẻ'); ok(JSON.stringify(r).length < 26000, 'dài');
});
test('một giai đoạn cũ: đúng ngày đầu cuối, giá quy theo tỷ lệ, báo đợt chia tách ước tính', async () => {
  let r = await call('doc_nen', { ma: 'HPG', tu_ngay: '2009-06', den_ngay: '2010-03', khung: 'ngay' }); eq([r.khoang.tu, r.khoang.den, r.trang_thai, r.khoang.gia_moi_nhat.ngay], ['2009-06-01', '2010-03-31', 'đã chốt', '2026-12-28']);
  ok(/0\.735/.test(r.gia_cu.cach_noi) && r.gia_cu.uoc_tinh.includes(SPLIT), JSON.stringify(r.gia_cu)); const b = at(r, '2009-09-15'); ok(Math.abs(b[4] / 1000 / truth('2009-09-15').c - 1) < 0.02, b[4] + ' ' + truth('2009-09-15').c);
  r = await call('doc_nen', { ma: 'HPG', tu_ngay: '2011', den_ngay: '2011', khung: 'ngay' }); ok(/không có đợt/.test(r.gia_cu.uoc_tinh)); eq(at(r, '2011-03-15')[4], Math.round(truth('2011-03-15').c * 1000 * 10) / 10 >= 1000 ? Math.round(truth('2011-03-15').c * 1000) : Math.round(truth('2011-03-15').c * 1e4) / 10);
  r = await call('doc_nen', { ma: 'REE', den_ngay: '2009-02-24', so_nen: 50 }); eq([r.nen.length, r.nen_cuoi, r.khung], [50, '2009-02-24', 'ngày']);
  r = await call('doc_nen', { ma: 'REE', tu_ngay: '2006', so_nam: 2 }); eq([r.khoang.tu, r.khoang.den.slice(0, 7), r.khung], ['2006-01-02', '2008-01', 'tuần']);
});
test('chỉ số: nối trước 24/8/2017; hỏi nhiều nến hơn VNDirect có thì cũng nối', async () => {
  let r = await call('doc_nen', { ma: 'VNINDEX', tu_len_san: true }); eq([r.khoang.tu, r.gia_cu.truoc_ngay, r.don_vi], ['2000-07-28', '2017-08-24', 'giá: điểm']);
  r = await call('doc_nen', { ma: 'VNINDEX', khung: 'thang', so_nen: 200 }); eq([r.nen.length, r.thieu], [200, []]); ok(r.gia_cu);
});
test('quá dài thì trả phần mới nhất và chỉ cách đọc tiếp', async () => {
  const r = await call('doc_nen', { ma: 'REE', tu_len_san: true, khung: 'ngay' }); eq(r.nen.length, 800); const n = r.luu_y.find((x) => /Còn \d+ nến/.test(x)), z = /den_ngay = ([\d-]+)/.exec(n)[1]; ok(z < r.nen[0][0], n);
  const q = await call('doc_nen', { ma: 'REE', tu_ngay: '2000-07-28', den_ngay: z, khung: 'ngay' }); eq([q.nen.length, q.nen_cuoi], [800, z]);
});
test('mã lên sàn sau 2013, mã không nối được, nguồn cũ hỏng: nói đúng từng trường hợp', async () => {
  let r = await call('doc_nen', { ma: 'MWG', tu_len_san: true }); eq([r.khoang.tu, r.gia_cu, r.thieu], ['2014-07-14', undefined, []]);
  r = await call('doc_nen', { ma: 'SDT', tu_len_san: true }); eq([r.khoang.tu, r.gia_cu], ['2013-01-02', undefined]); ok(/không khớp để nối \(hở \d+ ngày\)/.test(r.thieu[0]), r.thieu[0]);
  net.vps = false; r = await call('doc_nen', { ma: 'PVD', tu_len_san: true }); ok(/VPS.*không trả lời/.test(r.thieu[0]) && r.khoang.tu === '2013-01-02', r.thieu[0]); await rejects(call('doc_nen', { ma: 'PVD', tu_ngay: '2008', den_ngay: '2009' }), /chỉ có giá từ 2013-01-02.*không trả lời/);
  net.vps = true; r = await call('doc_nen', { ma: 'PVD', tu_len_san: true }); eq([r.khoang.tu, r.thieu], ['2006-12-05', []], 'lần sau thử lại được');
});
test('mã ngoài Việt Nam: chọn khoảng được, không có phần giá VPS', async () => {
  const n = asked.length, r = await call('doc_nen', { ma: 'BTC', tu_len_san: true }); eq([r.khoang.tu, r.khung, r.gia_cu, asked.length], ['2017-08-17', 'tháng', undefined, n]);
});
test('tham số sai báo câu rõ', async () => {
  await rejects(call('doc_nen', { ma: 'REE', tu_ngay: '2008-02-31' }), /tu_ngay ghi dạng/); await rejects(call('doc_nen', { ma: 'REE', den_ngay: 'năm ngoái' }), /den_ngay ghi dạng/); await rejects(call('doc_nen', { ma: 'REE', tu_ngay: '2010', den_ngay: '2009' }), /trước den_ngay/);
  await rejects(call('doc_nen', { ma: 'REE', tu_ngay: '2010', tu_len_san: true }), /không gửi cả hai/); await rejects(call('doc_nen', { ma: 'REE', so_nen: 900 }), /1 đến 800/); await rejects(call('doc_nen', { ma: 'REE', den_ngay: '1999' }), /chỉ có giá từ 2000-07-28/);
});
test('vẽ được nét neo ở nến cũ, giá thấp hơn nay nhiều lần; giá sai đơn vị vẫn bị chặn', async () => {
  const p = (d) => ({ ngay: d, gia: Math.round(truth(d).l * 1e4) / 10 }), y = (diem) => ({ ma: 'REE', khung: 'thang', nhan_dinh: 'x', net: [{ loai: 'duong_xu_huong', diem: diem, ly_do: 'nối hai đáy' }] });
  await call('ve_do_thi', y([p('2003-04-01'), p('2009-02-24')])); eq(db.layer.items[0].points.map((q) => iso(q.timestamp)).slice(0, 2), ['2003-04-01', '2009-02-24']);
  await rejects(call('ve_do_thi', y([{ ngay: '2009-02-24', gia: 0.9 }, p('2010-02-24')])), /lệch quá xa/); await rejects(call('ve_do_thi', y([p('2009-02-24'), { ngay: '1999-02-24', gia: 400 }])), /trước nến đầu tiên/);
});
test('Phòng phân tích: mặc định giữ như trang web, hỏi cả lịch sử thì nối', async () => {
  let r = await call('phan_tich_ma', { ma: 'REE', muc: 'kenh_dai_han' }); eq([r.nen_tu, r.gia_cu], ['2013-01-02', undefined]); const a = r.kenh_dai_han.so_nam;
  r = await call('phan_tich_ma', { ma: 'REE', muc: 'kenh_dai_han,mua_vu,ho_so_rui_ro', tu_len_san: 'true' }); eq([r.nen_tu, r.gia_cu[0].ma, r.gia_cu[0].truoc_ngay, r.mua_vu.tinh_tu_nam], ['2000-07-28', 'REE', '2013-01-02', 2000]); ok(r.kenh_dai_han.so_nam > a + 10, r.kenh_dai_han.so_nam);
  r = await call('phan_tich_ma', { ma: 'REE', muc: 'mua_vu', so_nam: 20, tru_chi_so: true }); ok(r.nen_tu.startsWith('2006-12') && r.gia_cu.map((x) => x.ma).join() === 'REE,VNINDEX', r.nen_tu + JSON.stringify(r.gia_cu));
  r = await call('phan_tich_nhieu_ma', { cong_cu: 'dua_tai_san', ma: 'REE,VNINDEX', so_nam: 20 }); ok(r.tu.startsWith('2006') || r.tu.startsWith('2007-01'), r.tu); eq(r.gia_cu.length, 2);
  r = await call('phan_tich_nhieu_ma', { cong_cu: 'dua_tai_san', ma: 'REE,VNINDEX' }); eq(r.gia_cu, undefined);
  r = await call('tinh_toan', { phep: 'tich_san', ma: 'VNINDEX', so_nam: 15 }); ok(r.tu.startsWith('2011-12') || r.tu.startsWith('2012-01'), r.tu); eq(r.gia_cu[0].truoc_ngay, '2017-08-24');
});
(async () => { for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { failn++; console.log('✗ ' + n + '\n   ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n   ')); } } console.log(pass + '/' + jobs.length + ' bài kiểm tra đạt.'); process.exit(failn ? 1 : 0); })();
