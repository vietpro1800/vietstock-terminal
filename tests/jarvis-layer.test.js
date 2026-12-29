// Kiểm thử lớp hình Jarvis trên web (js/jarvis-layer.js, phần nét Jarvis của js/chart.js): node tests/jarvis-layer.test.js
const path = require('path'), ROOT = path.join(__dirname, '..'), store = {};
globalThis.window = globalThis; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const nop = () => {}, fakeEl = () => ({ classList: { toggle: nop, add: nop }, querySelector: () => fakeEl(), addEventListener: nop, setAttribute: nop });
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' }); globalThis.document = { documentElement: { dataset: {} }, addEventListener: nop, hidden: false }; globalThis.addEventListener = nop; globalThis.setInterval = () => 0;
['config', 'indicators', 'chart-super', 'chart-studies', 'chart-drawings', 'chart-auto-tools', 'chart-auto', 'chart', 'jarvis-layer'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const J = VST.jarvis, clean = VST.chartTools.cleanDrawing; let pass = 0, fail = 0; const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }, ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const item = (id, o) => Object.assign({ id: id, name: 'vstAutoLine', ten: 'Nét ' + id, why: 'lý do', points: [{ timestamp: 1e12, value: 25 }, { timestamp: 1.1e12, value: 26 }], extendData: { color: '#089981', extend: 'right', text: 'Chữ', textAt: 'edge', axis: true } }, o);
const row = (o) => Object.assign({ symbol: 'HPG', updated_at: 'u1', layer: { at: '2026-12-28T10:00:00Z', day: '2026-12-28', note: 'n', items: [item('a'), item('b', { name: 'vstAutoPath', pct: 45, ten: 'Tăng · 45% (Jarvis ước lượng)', extendData: { arrow: true, tail: true, title: 'Tăng 45% (Jarvis ước lượng)' } })], studies: [{ id: 'rsi', params: { period: 14 } }, { id: 'atr', params: {} }] }, state: {}, trash: [] }, o);

test('lớp hình: bỏ nét đã xóa, hình lạ, giữ nhãn và lý do; chưa vẽ thì null', () => {
  const v = J.view(row({ state: { off: ['a'] } }), clean); eq([v.all.length, v.items.map((x) => x.id), v.items[0].pct, v.items[0].extendData.tail, v.items[0].why], [2, ['b'], 45, true, 'lý do']); eq(v.all[0].extendData.axis, true);
  eq(J.view(row({ layer: {} }), clean), null); const bad = row(); bad.layer.items.push(item('x', { name: 'laLung' }), { id: 1 }, null); eq(J.view(bad, clean).all.length, 2);
});
test('chỉ báo của Jarvis: gỡ, chỉnh được nhớ riêng, không lẫn vào chỉ báo của người dùng', () => {
  const v = J.view(row(), clean); eq(v.studies.map((x) => x.uid), ['jv_1', 'jv_2']); const b = VST.chartStudies.normalizeList(v.studies), me = { uid: 'u1', id: 'sma', params: {} };
  eq(J.userStudies(b, [me].concat(b)), { list: [me], studies: {} }); eq(J.userStudies(b, [me, b[1]]).studies, { jv_1: null }); const e = Object.assign({}, b[0], { hidden: true }); eq(J.userStudies(b, [e, b[1]]).studies, { jv_1: e });
  eq(J.view(row({ state: { studies: { jv_1: null } } }), clean).studies.map((x) => x.uid), ['jv_2']);
});
test('hộp Jarvis: chữ từ máy chủ luôn được thoát ký tự, đủ nút, báo bản vẽ cũ', () => {
  const r = row(); r.layer.note = '<img src=x onerror=1>'; r.layer.day = '2026-01-01'; r.layer.items[0].ten = '<b>x'; r.trash = [{ id: 't', at: '2026-12-28T01:00:00Z', why: '<i>', items: [{}] }]; r.v = J.view(r, clean); const h = J.html('HPG', r, ['VCB']);
  ok(!/<img|<b>x|<i>/.test(h), h); ['hide', 'fit', 'clear', 'restore', 'open', 'off'].forEach((k) => ok(h.includes('data-act="' + k + '"'), k)); ok(/ngày\. Nên nhờ/.test(h)); ok(/Kịch bản/.test(h) && /ước lượng/.test(h)); ok(/chưa vẽ/.test(J.html('VCB', null, [])));
});
test('nét Jarvis người dùng đã sửa giữ dấu nguồn để không vẽ trùng', () => {
  eq(clean({ name: 'vstNote', points: [{ timestamp: 1, value: 2 }], extendData: { text: 'a', src: 'jv:a-1' } }).extendData, { text: 'a', src: 'jv:a-1' }); eq(clean({ name: 'vstNote', points: [{ timestamp: 1, value: 2 }], extendData: { text: 'a', src: 'khac' } }).extendData, { text: 'a' });
  const l = VST.chartTools.drawingRows([{ id: 1, name: 'segment', points: [], extendData: { src: 'jv:a' } }, { id: 2, name: 'segment', points: [] }]); eq(l.map((x) => x.jarvis), [true, false]);
});
test('nét Jarvis bản cũ: nhận theo bản vẽ, khôi phục thì thành nét của người dùng, hộp tách hai loại, ghi chỉ báo đang bật', async () => {
  eq([J.isGone(['tqranx'], 'jv:tqranx-3'), J.isGone(['tqranx'], 'jv:tqrjb9-3'), J.isGone(['tqranx'], 'trend|x'), J.isGone(null, 'jv:tqranx-3'), J.isGone(['tqranx'], undefined)], [true, false, false, false, false]);
  const old = { name: 'vstAutoLine', points: [{ timestamp: 1, value: 2 }], extendData: { src: 'jv:tqranx-3', text: 'Cản' } }, r = row({ trash: [{ id: 't', kind: 'cu', at: '2026-12-28T01:00:00Z', why: 'thay', items: [old] }] }); r.layer.gone = ['tqranx'];
  delete require.cache[require.resolve('../js/jarvis-layer.js')]; const K = require('../js/jarvis-layer.js'), S = require('./jarvis-sample.js'), back = []; let swept = 0;
  VST.auth = { client: S.client([r], []) }; VST.ChartView = { symbols: () => ['HPG'], refreshJarvis: nop, shows: () => true, sweepReplaced: () => { swept++; return 1; }, addDrawings: (s, l) => { back.push(...l); return l.length; } };
  await K.start({ button: fakeEl(), symbol: () => 'HPG', notice: nop, open: nop, studies: () => [{ uid: 'u1', id: 'bubble', params: {} }, { uid: 'jv_1', id: 'rsi', params: {} }, { uid: 'u2', id: 'sma', params: {}, hidden: true }] });
  eq([swept, K.replaced('HPG', 'jv:tqranx-9'), K.replaced('VCB', 'jv:tqranx-9')], [1, true, false]); eq(K.row('HPG').state.on.ds, ['Dao động bong bóng (RSI) [bubble]']); eq(K.row('HPG').state.on.panes.map((x) => [x.id, x.p.len]), [['bubble', 14]]);
  const h = K.html('HPG', K.row('HPG'), []); ok(/Nét Jarvis bản cũ đã được thay/.test(h) && !/Nét của bạn Jarvis đã xóa/.test(h));
  await new Promise((f) => setTimeout(f, 450)); Object.keys(store).forEach((k) => delete store[k]);
  eq(K.free('HPG', old).extendData, { text: 'Cản' }); eq(K.free('HPG', Object.assign({}, old, { extendData: { src: 'jv:moi1-1' } })).extendData, { src: 'jv:moi1-1' });
});
test('tổng tối đa 2 chỉ báo: người dùng bật đủ 2 khung dưới nến thì Jarvis không còn chỗ; loại nằm trên nến, cột khối lượng, chỉ báo đang ẩn không đếm', () => {
  const T = VST.chartTools, m = (l) => T.jarvisRoom(l.map((x, i) => Object.assign({ uid: 'u' + i, params: {} }, typeof x === 'string' ? { id: x } : x)));
  eq(m(['vp', 'vol', 'ribbon', 'bubble', 'sqz', 'halftrend']), 0); eq(m(['vol', 'sma', 'ribbon', 'bubble']), 1); eq(m(['vol', 'sma']), 2); eq(m(['rsi', 'macd', 'sqz']), 0);
  eq(m(['rsi', { id: 'sqz', hidden: true }]), 1); eq(m([{ id: 'rsi', pane: 'price' }, { id: 'sma', pane: 'own' }]), 1); eq(m([{ id: 'rsi', uid: 'jv_1' }, 'sqz']), 1);
});
test('mã Jarvis chưa vẽ: chỉ báo đang bật vẫn được ghi, nhờ dòng gần nhất; không đổi thì không ghi lại; đồ thị chưa dựng thì chưa ghi', async () => {
  delete require.cache[require.resolve('../js/jarvis-layer.js')]; const K = require('../js/jarvis-layer.js'), S = require('./jarvis-sample.js'); let mine = null;
  VST.auth = { client: S.client([row()], []) }; VST.ChartView = { symbols: () => ['VCB'], refreshJarvis: nop, shows: () => true };
  await K.start({ button: fakeEl(), symbol: () => 'VCB', notice: nop, open: nop, studies: () => mine }); eq(K.row('HPG'), null);
  mine = [{ uid: 'a', id: 'vol', params: {} }, { uid: 'b', id: 'sqz', params: {} }, { uid: 'c', id: 'ribbon', params: {} }, { uid: 'd', id: 'rvol', params: {}, pane: 'price' }]; await K.poll(); await new Promise((f) => setTimeout(f, 20));
  const on = K.row('HPG').state.on; eq([on.ds.length, on.panes.map((x) => x.id)], [4, ['sqz']]); K.symbolChanged(); eq(K.row('HPG').state.on.at, on.at); mine = mine.slice(0, 1); K.symbolChanged(); eq(K.row('HPG').state.on.panes, []);
  await new Promise((f) => setTimeout(f, 450)); Object.keys(store).forEach((k) => delete store[k]);
});
test('luồng thật với máy chủ giả: tải, báo bản mới, xóa nét, lưu có điều kiện, khôi phục', async () => {
  const db = { HPG: row({ trash: [{ id: 't1', at: 'x', why: 'w', items: [{ name: 'segment', points: [{ timestamp: 1, value: 2 }, { timestamp: 2, value: 3 }] }] }] }) }, log = [], notes = [], fits = []; let upd = 1, pulls = 0;
  const q = (cols) => { let sym = null, base = null, patch = null, syms = null; const o = { order: () => o, limit: () => o, in: (_, l) => { syms = l; return o; }, eq: (k, v) => { if (k === 'symbol') sym = v; else base = v; return o; }, update: (p) => { patch = p; return o; }, select: () => o,
    then: (f, g) => { let data; if (patch) { const r = db[sym]; data = r.updated_at === base ? (Object.assign(r, patch, { updated_at: 'u' + (++upd) }), [{ updated_at: r.updated_at }]) : []; log.push([sym, patch, data.length]); } else data = Object.values(db).filter((r) => !syms || syms.includes(r.symbol)).map((r) => (syms ? JSON.parse(JSON.stringify(r)) : { symbol: r.symbol, updated_at: r.updated_at, at: r.layer.at })); return Promise.resolve({ data: data }).then(f, g); } }; return o; };
  VST.auth = { client: { from: () => ({ select: q, update: (p) => q().update(p) }) } }; const added = []; VST.ChartView = { symbols: () => ['HPG'], refreshJarvis: (s, f) => fits.push([s[0], !!f]), addDrawings: (s, l) => { added.push(s); return l.length; }, shows: () => true }; VST.chartSync = { pull: async () => { pulls++; } };
  await J.start({ button: fakeEl(), symbol: () => 'HPG', notice: (t) => notes.push(t), open: nop }); eq(J.of('HPG').items.length, 2); eq([fits[0], notes.length, pulls], [['HPG', true], 0, 0]);
  J.off('HPG', 'a'); eq(J.of('HPG').items.map((x) => x.id), ['b']); await new Promise((r) => setTimeout(r, 450)); eq(log.length, 1); eq([db.HPG.state.off, log[0][2]], [['a'], 1]);
  J.off('HPG', 'nguoi-dung'); eq(db.HPG.state.off, ['a']);
  // Jarvis vẽ lại đúng lúc người dùng ẩn: lựa chọn cũ không đè lên bản mới.
  J.set('HPG', { hide: true }); db.HPG = row({ updated_at: 'moi', layer: Object.assign(row().layer, { at: '2026-12-28T11:00:00Z', items: [item('c')] }), trash: [{ id: 't2', at: 'x', why: 'w', items: [] }] }); await new Promise((r) => setTimeout(r, 450)); eq([log[1][2], J.of('HPG').hide, J.of('HPG').items.map((x) => x.id), pulls], [0, false, ['c'], 1]);
  db.VCB = Object.assign(row({ updated_at: 'v' }), { symbol: 'VCB' }); db.VCB.layer.at = '2026-12-28T12:00:00Z'; await J.poll(); ok(/VCB/.test(notes.join()), notes.join()); eq(J.of('VCB'), null);
  const l = J.studies('HPG', [{ uid: 'mine', id: 'sma', params: {} }]); eq(l.length, 1); eq(J.of('HPG').studies.length, 0);
});
test('bài ý kiến: tải theo mã đang mở, báo bài mới từ chat, xem thêm, xóa, bảng lỗi thì nét vẽ vẫn chạy', async () => {
  const S = require('./jarvis-sample.js'), said = [], bag = Array.from({ length: 11 }, (_, i) => S.note('HPG', S.view({ at: '2026-11-' + String(i + 10) + 'T09:00:00Z' }))); let down = false; const real = S.client([row()], bag);
  VST.auth = { client: { from: (t) => { if (down && t === 'jarvis_notes') throw new Error('sập'); return real.from(t); } } }; delete require.cache[require.resolve('../js/jarvis-layer.js')]; const K = require('../js/jarvis-layer.js'); VST.ChartView.symbols = () => ['HPG'];
  await K.start({ button: fakeEl(), symbol: () => 'HPG', notice: (t) => said.push(t), open: nop }); eq([K.notes('HPG').list.length, K.notes('HPG').total, K.newest('HPG').slice(0, 10), said.length], [8, 11, '2026-11-20', 0]); await K.moreNotes('HPG'); eq(K.notes('HPG').list.length, 11);
  bag.push(S.note('HPG', S.chat({ at: '2026-12-01T09:00:00Z' }), 'chat'), S.note('VCB', S.view())); await K.poll(); eq([K.notes('HPG').total, K.notes('HPG').list[0].kind, K.notes('VCB'), K.written()], [12, 'chat', null, ['VCB', 'HPG']]); ok(/vừa lưu ý kiến VCB, HPG/.test(said.join()), said.join());
  const id = K.notes('HPG').list[0].id; await K.removeNote('HPG', id); eq([bag.some((x) => x.id === id), K.newest('HPG').slice(0, 10), K.notes('HPG').total], [false, '2026-11-20', 11]); await K.poll(); eq(said.length, 1);
  down = true; await K.poll(); eq(K.of('HPG').items.length, 2); down = false;
});
(async () => { for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { fail++; console.log('✗ ' + n + '\n  ' + (e.stack || e).split('\n').slice(0, 3).join('\n  ')); } } console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.'); process.exit(fail ? 1 : 0); })();
