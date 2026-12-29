// Kiểm thử công cụ đọc nến và vẽ của máy chủ MCP (supabase/functions/vst-mcp/draw.js) với nguồn giả: node tests/mcp-draw.test.js
// In một kết quả mẫu: node tests/mcp-draw.test.js <tên công cụ> '<tham số JSON>'
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
const src = fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-mcp/index.ts'), 'utf8');
Array.from(src.matchAll(/^import 'https[^\n]*?vietstock-terminal\/[^\/']+\/([^']+)';/gm)).forEach((m) => require(path.join(ROOT, m[1])));
const M = VST.mcp, DAY = 86400000, NOW = Date.parse('2026-12-28T10:00:00Z');
let pass = 0, failn = 0; const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const rejects = async (p, re) => { try { await p; } catch (e) { if (!e.user || !re.test(e.message)) throw new Error('lỗi khác: ' + e.message); return; } throw new Error('đáng ra phải lỗi ' + re); };
const iso = (t) => new Date(t).toISOString().slice(0, 10), LAST = Date.parse('2026-12-28');
// Giá đi theo sóng để đỉnh đáy biết trước: chu kỳ 40 ngày, biên 10%.
function series(all, base) { const out = []; for (let t = Date.parse('2022-01-03'); t <= LAST; t += DAY) { if (!all && !(new Date(t).getUTCDay() % 6)) continue; const p = base * (1 + 0.1 * Math.sin((out.length / 40) * 2 * Math.PI)); out.push({ t: t, o: p, h: p * 1.004, l: p * 0.996, c: p * 1.001, v: 1000 + out.length }); } return out; }
const net = { binance: true }, asked = []; const res = (j) => ({ ok: true, json: async () => j });
globalThis.fetch = async (u) => {
  u = decodeURIComponent(String(u)); asked.push(u); const q = (k) => (new RegExp('[?&]' + k + '=([^&]*)').exec(u) || [])[1];
  if (u.includes('dchart')) { const l = q('symbol') === 'XXX' ? [] : series(false, 25).filter((b) => b.t / 1000 >= +q('from')); return res({ s: 'ok', t: l.map((b) => b.t / 1000), o: l.map((b) => b.o), h: l.map((b) => b.h), l: l.map((b) => b.l), c: l.map((b) => b.c), v: l.map((b) => b.v) }); }
  if (u.includes('yahoo')) { const l = series(false, 200).filter((b) => b.t / 1000 >= +q('period1')); return res({ chart: { result: [{ meta: { gmtoffset: -18000 }, timestamp: l.map((b) => b.t / 1000 + 14.5 * 3600), indicators: { quote: [{ open: l.map((b) => b.o), high: l.map((b) => b.h), low: l.map((b) => b.l), close: l.map((b) => b.c), volume: l.map((b) => b.v) }] } }] } }); }
  if (u.includes('binance')) { if (!net.binance) throw new Error('451'); return res(series(true, 90000).filter((b) => b.t >= +q('startTime')).slice(0, 1000).map((b) => [b.t, '' + b.o, '' + b.h, '' + b.l, '' + b.c, '' + b.v])); }
  if (u.includes('coinbase')) { const a = Date.parse(q('start')), z = Date.parse(q('end')); return res(series(true, 90000).filter((b) => b.t >= a && b.t <= z).reverse().map((b) => [b.t / 1000, b.l, b.h, b.o, b.c, b.v])); }
  if (u.includes('frankfurter')) { const rates = {}; series(false, 1.1).forEach((b) => { rates[iso(b.t)] = { JPY: b.c * 100 }; }); return res({ rates: rates }); }
  return res({ data: [], totalPages: 1 });
};
const store = [], db = { items: [], at: '2026-12-28T01:00:00Z', layer: {}, state: {}, trash: [], drop: null, reply: 'ok' }, sent = [];
M.host = {
  rest: async (p) => { if (db.noRest) throw new Error('sập'); if (/^profiles/.test(p)) return [{ id: 'admin-1' }]; ok(/^jarvis_layers\?select=on:state->on&user_id=eq\.admin-1&/.test(p), p); return (db.on ? [{ on: db.on }] : []).concat(db.others || []); },
  rpc: async (n, b) => { sent.push([n, b]); if (n === 'jarvis_read') return { items: db.items, items_at: db.at, layer: db.layer, state: db.state, trash: db.trash, on: db.on }; if (n === 'jarvis_draw') { db.layer = b.p_layer; return '2026-12-28T10:00:00Z'; }
    if (n === 'jarvis_note') { const l = store.filter((x) => x.symbol === b.p_symbol); if (db.full) return { saved: db.full, n: l.length }; if (db.noNote) throw new Error('sập'); if (b.p_fix && l.length) { Object.assign(l[l.length - 1], { at: b.p_view.at, kind: b.p_kind, view: b.p_view }); return { saved: 'sua', n: l.length }; } store.push({ id: 'n' + store.length, symbol: b.p_symbol, at: b.p_view.at, kind: b.p_kind, view: b.p_view }); return { saved: 'moi', n: l.length + 1 }; }
    if (n === 'jarvis_notes') { const l = store.filter((x) => x.symbol === b.p_symbol).reverse(); return { total: l.length, notes: l.slice(0, b.p_limit) }; } return db.reply; },
  sign: async (t) => require('crypto').createHmac('sha256', 'k').update(t).digest('hex'),
};
const lastNote = (s) => store.filter((x) => x.symbol === (s || 'HPG')).slice(-1)[0];
const call = (n, a, now) => M.call(n, a, now || NOW);
const line = (o) => Object.assign({ loai: 'duong_xu_huong', diem: [{ ngay: '2026-09-01', gia: 23000 }, { ngay: '2026-10-28', gia: 23500 }], ly_do: 'nối hai đáy', chu: 'Hỗ trợ' }, o);
const plan = (o) => Object.assign({ ma: 'HPG', nhan_dinh: 'Giá đi trong kênh.', net: [line()] }, o);

test('đọc nến mọi thị trường: đúng đơn vị, đỉnh đáy nằm đúng nến, nói rõ nguồn', async () => {
  for (const [ma, base, unit, from] of [['HPG', 25000, /đồng/, /VNDirect/], ['VNINDEX', 25, /điểm/, /VNDirect/], ['aapl', 200, /USD/, /Yahoo/], ['BTC', 90000, /USD/, /Binance/], ['vàng', 90000, /USD/, /Binance PAXG/], ['USD/JPY', 110, /JPY/, /Frankfurter/]]) {
    const r = await call('doc_nen', { ma: ma, so_nen: 100 }); ok(Math.abs(r.dong_cua_cuoi / base - 1) < 0.12, ma + ' ' + r.dong_cua_cuoi); ok(unit.test(r.don_vi), ma + r.don_vi); ok(from.test(r.nguon), ma + r.nguon); eq(r.nen.length, 100, ma); eq(r.nen[99][0], r.nen_cuoi);
    const by = {}; r.nen.forEach((b) => { by[b[0]] = b; }); ok(r.dinh_day.length >= 4 && r.dinh_day.length <= 8, ma + ' ' + r.dinh_day.length); r.dinh_day.forEach((x) => { if (by[x.ngay]) eq(x.gia, by[x.ngay][x.loai === 'đỉnh' ? 2 : 3], ma + x.ngay); });
  }
  const live = (await call('doc_nen', { ma: 'BTC' })).trang_thai; ok(/đang chạy/.test(live), live); ok(/chốt/.test((await call('doc_nen', { ma: 'USDJPY' })).trang_thai));
});
test('Binance chặn thì lấy Coinbase và ghi rõ; nguồn không có thì báo câu dễ hiểu', async () => {
  net.binance = false; const r = await call('doc_nen', { ma: 'ETH', so_nen: 10 }); ok(/Coinbase ETH-USD/.test(r.nguon), r.nguon); eq(r.nen.length, 10); net.binance = true;
  await rejects(call('doc_nen', { ma: 'USOIL' }), /chưa đọc được nến/); await rejects(call('doc_nen', { ma: 'XXX' }), /không có nến/);
});
test('nến tuần: đỉnh đáy ghi đúng ngày xảy ra, không phải ngày cuối tuần', async () => {
  const w = await call('doc_nen', { ma: 'HPG', khung: 'tuan', so_nen: 60 }), day = {}; series(false, 25).forEach((b) => { day[iso(b.t)] = b; });
  w.dinh_day.forEach((x) => eq(x.gia, Math.round(day[x.ngay][x.loai === 'đỉnh' ? 'h' : 'l'] * 1000), x.ngay)); ok(w.dinh_day.some((x) => new Date(x.ngay).getUTCDay() !== 5));
});
test('chỉ báo kỹ thuật đọc được cả mã Mỹ, coin; mã Việt Nam như cũ', async () => {
  const a = await call('chi_bao_ky_thuat', { ma: 'AAPL', chi_bao: 'rsi, sma(50)' }); eq([a.ma, a.chi_bao.length, a.hoi_chan], ['AAPL', 2, null]); ok(/USD/.test(a.don_vi));
  const h = await call('chi_bao_ky_thuat', { ma: 'HPG', chi_bao: 'rsi' }); ok(h.nen_cuoi.dong_cua > 20000 && h.hoi_chan, 'hội chẩn');
});
test('vẽ: đổi đồng sang nghìn đồng, ngày nghỉ dời về phiên trước, mốc thời gian là 0 giờ UTC', async () => {
  const r = await call('ve_do_thi', plan({ net: [line({ diem: [{ ngay: '2026-09-06', gia: 23000 }, { ngay: '2026-10-28', gia: 23500 }] }), { loai: 'muc_ngang', diem: [{ ngay: '2026-08-03', gia: 27500 }], chu: 'Kháng cự 27,5', ly_do: 'đỉnh cũ', mau: 'đỏ' }], chi_bao: ['rsi(21)'] }));
  const y = db.layer, a = y.items[0]; eq([a.name, a.points[0].value, iso(a.points[0].timestamp), a.points[0].timestamp % DAY, a.extendData.extend, a.vis], ['vstAutoLine', 23, '2026-09-04', 0, 'right', 'day']);
  eq([y.items[1].extendData.axis, y.items[1].extendData.color, y.items[1].points[0].value, y.items[1].points[1].value, y.items[1].vis], [true, '#f23645', 27.5, 27.5, undefined]); eq(y.studies, [{ id: 'rsi', params: Object.assign(VST.chartStudies.defaults('rsi'), { period: 21, len: undefined }) }].map((x) => ({ id: x.id, params: y.studies[0].params }))); ok(Object.values(y.studies[0].params).includes(21));
  ok(r.canh_bao.some((x) => /không có phiên/.test(x))); eq(new Set(y.items.map((x) => x.id)).size, 2); ok(/symbol=HPG/.test(r.xem_tai)); eq(r.net_cua_chu_web_giu_nguyen, 0);
});
test('mỗi loại nét vẽ được với đúng số điểm, tên hình có thật trên web', async () => {
  const chart = fs.readFileSync(path.join(ROOT, 'js/chart.js'), 'utf8'), l = series(false, 25).slice(-120), names = {};
  for (const m of chart.matchAll(/T\('(\w+)', '([^']+)', '/g)) names[m[1]] = m[2];
  Object.keys(names).forEach((k) => eq(M.draw.NAMES[k], names[k], k));
  for (const k of Object.keys(M.draw.KINDS)) {
    const d = M.draw.KINDS[k]; ok(names[d.name] || /^vstAuto/.test(d.name), k);
    const pts = Array.from({ length: d.n }, (_, i) => { const b = l[i * 14 + 3]; return { ngay: iso(b.t), gia: Math.round((i % 2 ? b.h : b.l) * 1000) }; });
    await call('ve_do_thi', plan({ net: [{ loai: k, diem: pts, ly_do: 'thử', chu: 'Chữ', nhan: pts.map((_, i) => 'Đ' + i) }] })); const x = db.layer.items[0]; eq(x.name, d.name, k); ok(x.points.length >= d.n && x.points.every((p) => p.value > 20 && p.value < 30), k);
    await rejects(call('ve_do_thi', plan({ net: [{ loai: k, diem: pts.concat(Array(15).fill(pts[0])), ly_do: 'x' }] })), /cần .* điểm/);
  }
});
const P = (l) => l.map((x) => ({ ngay: x[0], gia: x[1] }));
// Nguồn giả: giá cuối ~25.000 đ, ATR ~0,8% (biên nến 0,8%).
test('kịch bản: nối từ giá cuối, 5 đến 8 đỉnh đáy xen kẽ, nét liền, ghi "Jarvis ước lượng", tổng không quá 100', async () => {
  await call('ve_do_thi', plan({ net: [], kich_ban: [] })).catch(() => {});
  const c = Math.round(((await call('doc_nen', { ma: 'HPG' })).dong_cua_cuoi)), A = (await call('doc_nen', { ma: 'HPG' })).atr14, K = (l) => { let v = c; return P(l.map((x) => [x[0], Math.round(v += x[1] * A)])); };
  const up = K([['2026-12-31', 2], ['2027-01-06', -1.2], ['2027-01-14', 3], ['2027-01-19', -1.5], ['2027-01-28', 3.4]]), dn = K([['2026-12-30', -2], ['2027-01-05', 1], ['2027-01-13', -3.2], ['2027-01-15', 1.3], ['2027-01-25', -2.5]]);
  const sc = (o) => Object.assign({ ten: 'Tăng', xac_suat: 45, ly_do: 'giữ được đáy', diem: up }, o), dnS = (o) => sc(Object.assign({ ten: 'Giảm', xac_suat: 30, diem: dn }, o));
  const r = await call('ve_do_thi', plan({ net: [], kich_ban: [sc(), dnS()] })), [u, d] = db.layer.items;
  eq([u.points.length, iso(u.points[0].timestamp), u.points[0].value, u.extendData.title, u.extendData.arrow, u.extendData.dash, u.extendData.color, d.extendData.color, u.pct], [6, '2026-12-28', +db.layer.close.toPrecision(10), 'Tăng 45% (Jarvis ước lượng)', true, undefined, '#089981', '#f23645', 45]); ok(/2026-12-28/.test(r.luu_y[0]));
  ok(!r.canh_bao.some((x) => /Kịch bản/.test(x)), r.canh_bao.join(' | '));
  const no = (o, re) => rejects(call('ve_do_thi', plan({ net: [], kich_ban: [].concat(o) })), re);
  await no([sc({ xac_suat: 60 }), dnS({ xac_suat: 60 })], /120%/); await no(sc({ ly_do: '' }), /thiếu ly_do/);
  await no(sc({ diem: P([['2026-12-01', 26000]]).concat(up.slice(1)) }), /sau nến cuối/); await no(sc({ diem: up.slice(0, 4).concat(P([['2029-01-01', 26000]])) }), /quá xa/);
  await no(sc({ diem: up.slice(0, 3) }), /cần 5 đến 8 điểm.*đã nhận 3/); await no(sc({ diem: K([1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ['2027-01-1' + i, i % 2 ? 2 : -1])) }), /đã nhận 9/);
  await no(sc({ diem: K([['2026-12-31', 1], ['2027-01-06', 1], ['2027-01-14', -1], ['2027-01-19', 1], ['2027-01-28', -1]]) }), /không phải đỉnh hay đáy/);
  await no([sc(), dnS({ diem: K([['2026-12-31', 1.8], ['2027-01-06', -3], ['2027-01-13', 1], ['2027-01-18', -3], ['2027-01-20', 1.2]]) })], /gần trùng nhau ở nhịp đầu/);
  const w = async (l) => (await call('ve_do_thi', plan({ net: [], kich_ban: [sc({ diem: K(l) })] }))).canh_bao.join(' | ');
  ok(/răng cưa/.test(await w([['2026-12-30', 2], ['2027-01-01', -1], ['2027-01-05', 2], ['2027-01-07', -1], ['2027-01-11', 2]]))); ok(/quá nhanh/.test(await w([['2026-12-29', 6], ['2027-01-06', -1.2], ['2027-01-14', 3], ['2027-01-19', -1.5], ['2027-01-28', 3.4]])));
  ok(/nhỏ hơn dao động/.test(await w([['2026-12-31', 2], ['2027-01-06', -0.3], ['2027-01-14', 3], ['2027-01-19', -1.5], ['2027-01-28', 3.4]])));
});
test('đường ngang ở một mức giá: không gợi ý trong mô tả, vẽ thì nhắc bỏ', async () => {
  const t = M.tools.find((x) => x.name === 've_do_thi'); ok(/Không vẽ đường ngang/.test(t.description)); ok(!/muc_ngang \(/.test(t.description)); ok(!/Kháng cự 27,5/.test(JSON.stringify(t.inputSchema))); ok(/xen kẽ/.test(t.description));
  const r = await call('ve_do_thi', plan({ net: [{ loai: 'muc_ngang', diem: [{ ngay: '2026-08-03', gia: 27500 }], ly_do: 'đỉnh cũ' }] })); ok(r.canh_bao.some((x) => /không muốn các đường ngang/.test(x)));
  const f = await call('ve_do_thi', plan({ net: [line({ diem: [{ ngay: '2026-09-04', gia: 23000 }, { ngay: '2026-10-28', gia: 23010 }] })] })); ok(f.canh_bao.some((x) => /không muốn các đường ngang/.test(x)), 'đường xu hướng nằm ngang');
});
test('chặn sai đơn vị, điểm ở tương lai, thiếu lý do, quá nhiều nét, quá nhiều chỉ báo; không ghi gì khi sai', async () => {
  const n = sent.filter((x) => x[0] === 'jarvis_draw').length;
  await rejects(call('ve_do_thi', plan({ net: [line({ diem: [{ ngay: '2026-09-01', gia: 23 }, { ngay: '2026-10-28', gia: 23.5 }] })] })), /đơn vị/); await rejects(call('ve_do_thi', plan({ net: [line({ diem: [{ ngay: '2026-09-01', gia: 23000 }, { ngay: '2027-01-28', gia: 23500 }] })] })), /sau nến cuối/);
  await rejects(call('ve_do_thi', plan({ net: [line({ ly_do: '' })] })), /ly_do/); await rejects(call('ve_do_thi', plan({ net: Array(21).fill(line()) })), /Tối đa 20/); await rejects(call('ve_do_thi', plan({ chi_bao: ['rsi', 'macd', 'atr'] })), /Tối đa 2/);
  await rejects(call('ve_do_thi', plan({ nhan_dinh: '' })), /nhan_dinh/); await rejects(call('ve_do_thi', plan({ net: [] })), /xoa_het/); await rejects(call('ve_do_thi', plan({ net: [line({ loai: 'hinh_tron' })] })), /loai nhận/); await rejects(call('ve_do_thi', plan({ net: [line({ mau: 'hồng' })] })), /Màu nhận/);
  await rejects(call('ve_do_thi', plan({ net: [line({ diem: [{ ngay: '2026-10-28', gia: 23000 }, { ngay: '2026-09-01', gia: 23500 }] })] })), /ngày cũ tới ngày mới/); eq(sent.filter((x) => x[0] === 'jarvis_draw').length, n);
  await call('ve_do_thi', { ma: 'HPG', xoa_het: true }); eq(db.layer, {});
});
const op = (o) => Object.assign({ quan_diem: 'cho', tom_tat: 'Rẻ nhưng chưa dừng giảm.', ky_thuat: '**Đoạn một.**\n\n  Đoạn   hai. ', co_ban: 'Lợi nhuận tăng.', ket_luan: 'Chờ.', dieu_lam_sai: 'Đóng cửa trên 27,5.', gia_lam_sai: 27500 }, o);
test('ý kiến đi cùng bản vẽ: giữ đoạn, đổi đơn vị, kèm số Xếp hạng máy chủ tự lấy, quý mới nhất', async () => {
  const real = M.call, f0 = globalThis.fetch; let r;
  M.call = (n, a, t) => (n === 'xep_hang_co_ban' ? Promise.resolve({ ky_so_lieu: 'Q3/2026', phien_gia: '2026-12-28', diem: 70, hang: 5, tong_so_ma: 1400, nganh: 'Thép', hang_trong_nganh: '1/9', pe: 6, pb: 1, gia_dong: 25025, dinh_gia: { gia_tri_hop_ly_dong: 30125, thap_nhat_dong: 11385, cao_nhat_dong: 50000, chenh_so_gia_pct: 20.4 } }) : real(n, a, t));
  globalThis.fetch = async (u, o) => (/financial_statements/.test(String(u)) ? res({ data: [{ code: 'HPG', fiscalDate: '2026-09-30' }], totalPages: 1 }) : f0(u, o));
  try { r = await call('ve_do_thi', plan({ y_kien: op({ quan_diem: 'Chờ' }) })); } finally { M.call = real; globalThis.fetch = f0; }
  const v = lastNote().view; eq(db.layer.view, undefined); eq([v.stance, v.tech, v.fund, v.stop, v.q, v.at, v.day, v.rank.fair, v.rank.lo, v.rank.up, v.miss], ['cho', 'Đoạn một.\nĐoạn hai.', 'Lợi nhuận tăng.', 27.5, 'Q3/2026', db.layer.at, '2026-12-28', 30.13, 11.39, 20.4, undefined]); ok(v.close === db.layer.close && v.atr > 0 && v.atr < 0.1); eq([r.y_kien.quan_diem, r.y_kien.so_hien_canh_bai.gia_tri_hop_ly_dong, r.canh_bao.filter((x) => /y_kien/.test(x))], ['Chờ', 30130, []]);
  ok(VST.jarvisView.clean(lastNote()), 'web đọc được'); const got = await call('doc_net_ve', { ma: 'HPG' }), back = got.y_kien_gan_nhat; eq([back.quan_diem, back.co_ban, back.gia_lam_sai, back.ky_so_xep_hang, got.so_bai_y_kien], ['Chờ', 'Lợi nhuận tăng.', 27500, 'Q3/2026', 1]); ok(/thêm bài mới.*HPG có 1 bài/.test(r.y_kien.da_luu));
});
test('ý kiến: vẽ lại thì thêm bài, bài cũ giữ; sửa bài vừa lưu thì thay; quên bài thì nhắc; nguồn số lỗi vẫn lưu', async () => {
  const n0 = store.length, r = await call('ve_do_thi', plan({ y_kien: op({ co_ban: undefined }) })); ok(/Xếp hạng/.test(lastNote().view.miss[0]) && lastNote().view.rank === undefined); ok(r.canh_bao.some((x) => /co_ban/.test(x))); eq([r.y_kien.thieu.length, store.length], [1, n0 + 1]);
  const q = await call('ve_do_thi', plan(), NOW + 3600000); ok(q.canh_bao.some((x) => /Chưa có y_kien/.test(x))); eq([q.y_kien, store.length], [undefined, n0 + 1]);
  const w = await call('ve_do_thi', plan({ sua_bai_vua_luu: true, y_kien: JSON.stringify(op({ quan_diem: 'mua' })) /* Claude giữ danh sách công cụ cũ gửi dạng chuỗi */ })); eq([lastNote().view.stance, store.length], ['mua', n0 + 1]); ok(w.canh_bao.some((x) => /cùng chiều/.test(x)) && /đã sửa bài/.test(w.y_kien.da_luu));
  await call('ve_do_thi', { ma: 'HPG', xoa_het: true }); eq([db.layer, store.length], [{}, n0 + 1]); db.full = 'day_ma'; const f = await call('ve_do_thi', plan({ y_kien: op() })); ok(f.canh_bao.some((x) => /CHƯA lưu bài.*100 bài/.test(x)) && db.layer.items.length === 1); db.full = null; db.noNote = true; ok((await call('ve_do_thi', plan({ y_kien: op() }))).canh_bao.some((x) => /CHƯA lưu được bài/.test(x))); db.noNote = false;
});
test('lưu câu trả lời từ chat: không đụng nét vẽ, cần câu chủ web bảo lưu; đọc lại có giá sau đó và mức sai', async () => {
  const n = () => sent.filter((x) => x[0] === 'jarvis_draw').length, d0 = n(), k0 = store.length, a = { ma: 'VNM', cau_hoi: 'mua được chưa', tom_tat: 'Chưa.', noi_dung: '**Một.**\n\nHai.', loi_yeu_cau: 'lưu lên web' };
  for (const [o, re] of [[{ loi_yeu_cau: '' }, /loi_yeu_cau/], [{ noi_dung: '' }, /noi_dung/], [{ quan_diem: 'bán' }, /quan_diem/], [{ noi_dung: 'a'.repeat(6001) }, /tối đa 6000/], [{ gia_lam_sai: 25 }, /đơn vị/]]) await rejects(call('luu_y_kien', Object.assign({}, a, o)), re); eq(store.length, k0);
  const r = await call('luu_y_kien', a), x = lastNote('VNM'); eq([x.kind, x.view.body, x.view.ask, x.view.stance, x.view.rank, x.view.ref, n()], ['chat', 'Một.\nHai.', 'mua được chưa', undefined, undefined, { day: '2026-12-28', close: x.view.close }, d0]); ok(/Nét vẽ không đổi/.test(r.ket_qua)); db.full = 'day'; await rejects(call('luu_y_kien', a), /3.000 bài/); db.full = null;
  const l = series(false, 25), b = l[l.length - 41], v = Object.assign({}, x.view, { stance: 'mua', at: iso(b.t) + 'T09:00:00Z', day: iso(b.t), close: b.c, ref: undefined, stop: b.c * 0.97 }); store.push({ id: 'cu', symbol: 'MWG', at: v.at, kind: 'chat', view: v });
  const g = await call('doc_y_kien', { ma: 'MWG' }), o = g.bai[0], w = l.slice(-40).find((q) => q.c < v.stop); eq([g.tong_so_bai, o.loai, o.gia_luc_viet, o.noi_dung, o.so_phien_da_qua], [1, 'lưu từ chat', Math.round(b.c * 1000), 'Một.\nHai.', 40]); ok(w, 'dữ liệu thử phải qua mức'); eq(o.muc_sai_da_bi_qua, { ngay: iso(w.t), dong_cua: Math.round(w.c * 1000) }); eq((await call('doc_y_kien', { ma: 'FPT' })).bai, []);
});
test('ý kiến cho chỉ số, coin: chỉ kỹ thuật, không hỏi Xếp hạng', async () => {
  const p = { ma: 'BTC', nhan_dinh: 'x', net: [{ loai: 'muc_ngang', diem: [{ ngay: '2026-11-02', gia: 95000 }], ly_do: 'x' }], y_kien: op({ gia_lam_sai: 99000 }) }, r = await call('ve_do_thi', p), v = lastNote('BTCUSD').view; eq([v.fund, v.rank, v.miss, v.stop], [undefined, undefined, undefined, 99000]); ok(r.canh_bao.some((x) => /không có số Xếp hạng/.test(x)));
});
test('ý kiến sai thì chưa vẽ gì: thiếu phần, quan điểm lạ, quá dài, sai đơn vị', async () => {
  const n = sent.filter((x) => x[0] === 'jarvis_draw').length; for (const [o, re] of [[{ quan_diem: 'bán' }, /quan_diem/], [{ ky_thuat: ' ' }, /thiếu ky_thuat/], [{ ket_luan: '' }, /thiếu ket_luan/], [{ co_ban: 'a'.repeat(2601) }, /tối đa 2600/], [{ gia_lam_sai: 27.5 }, /đơn vị/]]) await rejects(call('ve_do_thi', plan({ y_kien: op(o) })), re);
  await rejects(call('ve_do_thi', plan({ y_kien: 'chờ' })), /đối tượng/); eq(sent.filter((x) => x[0] === 'jarvis_draw').length, n);
});
test('cảnh báo khi điểm neo xa nến hoặc đường bị nến xuyên qua', async () => {
  const r = await call('ve_do_thi', plan({ net: [line({ diem: [{ ngay: '2026-09-01', gia: 20000 }, { ngay: '2026-10-28', gia: 25000 }] })] })); ok(r.canh_bao.some((x) => /cách nến/.test(x)), JSON.stringify(r.canh_bao));
  const t = await call('ve_do_thi', plan({ net: [line({ diem: [{ ngay: '2026-06-01', gia: 25000 }, { ngay: '2026-10-28', gia: 25000 }] })] })); ok(t.canh_bao.some((x) => /bên kia đường/.test(x)), JSON.stringify(t.canh_bao));
});
test('đọc nét cũ: đánh số, đổi về đồng, nhận ra nét Jarvis chủ web đã chỉnh, nét đã bị xóa khỏi lớp', async () => {
  db.items = [{ name: 'segment', points: [{ timestamp: Date.parse('2026-09-01'), value: 23.1 }, { timestamp: Date.parse('2026-10-28'), value: 23.6 }] }, { name: 'vstAutoLine', points: [{ timestamp: Date.parse('2026-09-01'), value: 27.5 }], extendData: { text: 'Kháng cự', src: 'jv:abc-1' }, lock: true }];
  await call('ve_do_thi', plan()); db.state = { off: [db.layer.items[0].id] };
  const r = await call('doc_net_ve', { ma: 'HPG' }); eq(r.net_cua_chu_web.map((x) => [x.so, x.loai, x.diem[0].gia, x.khoa]), [[1, 'Đường xu hướng', 23100, undefined], [2, 'Đường có nhãn', 27500, true]].map((x) => x.map((v) => v === undefined ? null : v)).map((x) => x)); ok(/Jarvis/.test(r.net_cua_chu_web[1].nguon_goc)); eq(r.lop_jarvis.net[0].chu_web_da_xoa, true); db.state = {};
});
test('vẽ lại: báo số nét Jarvis bản trước bị thay, đọc nét nói rõ nét nào sẽ bị thay và chỉ báo chủ web đang bật', async () => {
  const jv = { name: 'vstAutoPath', points: [{ timestamp: Date.parse('2026-09-01'), value: 23 }], extendData: { src: 'jv:tqranx-7' } }, keep = db.items; db.items = [keep[0], jv]; db.on = { at: '2026-12-28T01:00:00Z', ds: ['Dao động bong bóng (RSI) [bubble]'] };
  const r = await call('doc_net_ve', { ma: 'HPG' }); ok(/ve_do_thi sẽ thay/.test(r.net_cua_chu_web[1].nguon_goc)); eq([r.net_cua_chu_web[0].nguon_goc, r.chi_bao_chu_web_dang_bat], [undefined, db.on.ds]); eq((await call('ve_do_thi', plan())).net_jarvis_ban_cu_da_thay, 1); db.items = keep;
});
test('chỉ báo: nhận mọi siêu chỉ báo gợi ý, báo khi trùng ý với nhau hoặc với chỉ báo đang bật; mô tả không lấy RSI làm ví dụ', async () => {
  const ids = 'sqz sqzpro utbot halftrend chandelier ssl trendmagic wavetrend fisher qqe lrsi weis cvd rvol wae minervini'.split(' '), warn = async (l) => (await call('ve_do_thi', plan({ chi_bao: l }))).canh_bao.filter((x) => /[Cc]hỉ báo/.test(x)), d = M.tools.find((x) => x.name === 've_do_thi').inputSchema.properties.chi_bao.description;
  for (const id of ids) { await call('ve_do_thi', plan({ chi_bao: [id] })); eq(db.layer.studies.map((x) => x.id), [id]); ok(d.includes(id), id); }
  ok(/Bong|bong bóng/.test((await warn(['rsi'])).join())); ok(!/"rsi/.test(d)); db.on = undefined; eq(await warn(['rsi']), []); eq(await warn(['sqz', 'weis']), []); ok(/cùng đo nén/.test((await warn(['sqz', 'sqzpro'])).join()));
});
test('tổng chỉ báo tối đa 2, tính cả chỉ báo chủ web bật dưới nến: đủ 2 thì từ chối và chỉ cách đọc số, có 1 thì thêm 1', async () => {
  const at = (h) => '2026-12-29T0' + h + ':00:00Z', V = ['Hồ sơ khối lượng [vp]', 'Khối lượng [vol]', 'Dải băng MA + Fibonacci tự động [ribbon]', 'Dao động bong bóng (RSI) [bubble]', 'Squeeze Momentum (nén biến động) [sqz]', 'Half Trend [halftrend]'], drawn = () => sent.filter((x) => x[0] === 'jarvis_draw').length;
  // Dòng của VIC lúc chị báo lỗi (bản web cũ chỉ ghi tên): hai khung dưới nến, bốn loại nằm trên nến không đếm.
  db.on = undefined; db.others = [{ on: { at: at(1), ds: V } }]; let r = await call('doc_net_ve', { ma: 'HPG' });
  eq([r.chi_bao_chu_web_dang_bat, r.chi_bao_tinh_vao_gioi_han.map((x) => x.goi), r.chi_bao_con_duoc_them, r.thieu], [V, ['bubble(14,3)', 'sqz(20,2,1.5)'], 0, []]); ok(/bubble\(14,3\), sqz\(20,2,1\.5\)/.test(r.luu_y[0]));
  const n = drawn(); await rejects(call('ve_do_thi', plan({ chi_bao: ['halftrend', 'rvol'] })), /CHƯA vẽ.*phải bỏ trống.*bubble\(14,3\), sqz/); await rejects(call('ve_do_thi', plan({ chi_bao: ['rvol'] })), /phải bỏ trống/); eq(drawn(), n);
  await call('ve_do_thi', plan()); eq([drawn(), db.layer.studies], [n + 1, []]);
  const num = await call('chi_bao_ky_thuat', { ma: 'HPG', chi_bao: 'bubble(14,3), sqz(20,2,1.5)' }); eq([num.chi_bao.length, num.thieu.filter((x) => /Bong|Squeeze/i.test(x))], [2, []]); ok(num.chi_bao.every((x) => Object.keys(x.gia_tri).length));
  // Bản ghi mới nhất ở mã khác được dùng, kèm tham số đang đặt.
  db.others.push({ on: { at: at(2), ds: ['Squeeze Momentum (nén biến động) [sqz]', 'MA [sma]'], panes: [{ id: 'sqz', p: { len: 30 } }] } }); r = await call('doc_net_ve', { ma: 'HPG' }); eq([r.chi_bao_tinh_vao_gioi_han[0].goi, r.chi_bao_con_duoc_them], ['sqz(30,2,1.5)', 1]);
  await rejects(call('ve_do_thi', plan({ chi_bao: ['halftrend', 'rvol'] })), /chỉ được gửi thêm 1/); await call('ve_do_thi', plan({ chi_bao: ['rvol'] })); eq(db.layer.studies.map((x) => x.id), ['rvol']);
  db.others.push({ on: { at: at(3), ds: ['MA [sma]'], panes: [] } }); await call('ve_do_thi', plan({ chi_bao: ['halftrend', 'rvol'] })); eq(db.layer.studies.length, 2);
  db.noRest = true; r = await call('doc_net_ve', { ma: 'HPG' }); eq([r.chi_bao_chu_web_dang_bat, r.chi_bao_con_duoc_them, r.thieu.length], [null, 2, 1]); db.noRest = false; db.others = undefined;
});
test('xóa nét của chủ web: phải qua hai bước, có lời đồng ý, đúng nét, còn hạn', async () => {
  const a = { ma: 'HPG', so: [2], ly_do: 'mức này đã bị phá' }, n = () => sent.filter((x) => x[0] === 'jarvis_drop').length, r = await call('xoa_net_cu', a);
  eq([r.chua_xoa, r.se_xoa.length, n()], [true, 1, 0]); ok(/CHƯA xóa/.test(r.luu_y[0]));
  await rejects(call('xoa_net_cu', Object.assign({ ma_xac_nhan: r.ma_xac_nhan }, a)), /loi_dong_y/); const yes = { ma_xac_nhan: r.ma_xac_nhan, loi_dong_y: 'ừ xóa đi' };
  await rejects(call('xoa_net_cu', Object.assign({}, a, yes, { so: [1] })), /Mã xác nhận sai/); await rejects(call('xoa_net_cu', Object.assign({}, a, yes), NOW + 61 * 60000), /hết hạn/); await rejects(call('xoa_net_cu', Object.assign({}, a, yes, { ma_xac_nhan: 'zzzzzzzz-000' })), /Mã xác nhận sai/);
  db.at = '2026-12-28T02:00:00Z'; await rejects(call('xoa_net_cu', Object.assign({}, a, yes)), /đã đổi/); db.at = '2026-12-28T01:00:00Z'; eq(n(), 0);
  db.reply = 'changed'; await rejects(call('xoa_net_cu', Object.assign({}, a, yes)), /chưa xóa gì/); db.reply = 'ok';
  const d = await call('xoa_net_cu', Object.assign({}, a, yes)); eq(d.da_xoa.length, 1); eq(sent[sent.length - 1], ['jarvis_drop', { p_symbol: 'HPG', p_idx: [1], p_base: db.at, p_why: a.ly_do, p_yes: 'ừ xóa đi' }]);
  await rejects(call('xoa_net_cu', { ma: 'HPG', so: [9], ly_do: 'x' }), /số thứ tự/);
});
test('chú thích quyền: đọc là đọc, vẽ là ghi, xóa là phá hủy; mô tả, kết quả đủ trường', async () => {
  const t = (n) => M.tools.find((x) => x.name === n).annotations; eq([t('doc_nen').readOnlyHint, t('doc_net_ve').readOnlyHint, t('ve_do_thi').readOnlyHint, t('ve_do_thi').destructiveHint, t('luu_y_kien').readOnlyHint, t('doc_y_kien').readOnlyHint, t('xoa_net_cu').readOnlyHint, t('xoa_net_cu').destructiveHint, t('gia_dinh_gia').readOnlyHint], [true, true, false, false, false, true, false, true, true]);
  ok(!/chỉ đọc/.test(M.guide)); for (const n of ['doc_nen', 'doc_net_ve', 'doc_y_kien']) { const r = await call(n, { ma: 'HPG' }); ok(r.nguon && Array.isArray(r.thieu), n); ok(JSON.stringify(r).length < 20000, n + ' dài'); }
});

(async () => {
  if (process.argv[2]) { console.log(JSON.stringify(await call(process.argv[2], JSON.parse(process.argv[3] || '{}')), null, 1)); return; }
  for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { failn++; console.log('✗ ' + n + '\n  ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n  ')); } }
  console.log(pass + '/' + (pass + failn) + ' bài kiểm tra đạt.'); process.exit(failn ? 1 : 0);
})();
