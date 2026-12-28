// Kiểm thử tab Ý kiến Jarvis (js/jarvis-view.js): node tests/jarvis-view.test.js
const path = require('path'), ROOT = path.join(__dirname, '..'), store = {};
globalThis.window = globalThis; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const V = require(path.join(ROOT, 'js/jarvis-view.js')), S = require('./jarvis-sample.js'), NOW = Date.parse('2026-12-28T13:00:00Z'); let pass = 0, fail = 0; const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }, ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const one = (o) => V.clean(S.note('HPG', S.view(o))), D = (d) => Date.parse(d) / 1000, bars = (l) => l.map((x) => ({ time: D(x[0]), close: x[1] })), ctx = (o) => Object.assign({ now: NOW, last: 17.8, symbol: 'HPG', stock: true, vn: true }, o), says = (v, c) => V.stale(v, ctx(c)).map((x) => x.text).join(' | ');

test('đọc bài: thiếu, hỏng thì null; số lạ bỏ, chữ giữ', () => {
  [null, {}, { view: {} }, { view: S.view({ stance: 'x' }) }, { view: S.view({ stance: '' }) }, { view: S.view({ close: 0 }) }, { view: S.view({ at: 'hôm qua' }) }].forEach((l) => eq(V.clean(l), null)); const v = one({ stop: 'x', rank: { fair: 'abc', pe: 5, q: 'Q3/2026' }, miss: [1, 'thiếu'], q: undefined }); eq([v.stop, v.rank.fair, v.rank.pe, v.miss, v.q], [null, null, 5, ['thiếu'], 'Q3/2026']);
  const k = V.clean(S.note('HPG', S.chat(), 'chat')); eq([k.kind, k.stance, k.body.split('\n').length, k.tech], ['chat', '', 2, '']);
});
test('mới viết thì không báo cũ; giá đi xa, qua mức sai, quý mới, quá lâu, bản vẽ mới hơn thì báo', () => {
  const v = one(); eq(says(v), ''); eq(says(v, { last: 18.9, quarter: 'Q3/2026' }), ''); ok(/tăng 9%/.test(says(v, { last: 19.4 }))); ok(/giảm 10,1%/.test(says(v, { last: 16 })));
  const hit = V.stale(v, ctx({ last: 19.7 })); ok(hit[0].hard && /trên 19,6/.test(hit[0].text)); ok(/dưới 17/.test(says(one({ stop: 17 }), { last: 16.9 }))); eq(says(one({ stop: 17 }), { last: 17.1 }), '');
  ok(/Q4\/2026.*Q3\/2026/.test(says(v, { quarter: 'Q4/2026' }))); ok(/Q1\/2027/.test(says(v, { quarter: 'Q1/2027' }))); eq(says(v, { quarter: 'Q2/2026' }), ''); ok(/11 ngày/.test(says(v, { now: NOW + 11 * 86400000 }))); ok(/mới hơn bài/.test(says(v, { drawnAt: '2026-12-28T14:00:00Z' })));
});
test('giá điều chỉnh cổ tức, chia tách sau ngày viết: so theo dãy nến mới, không báo nhầm', () => {
  const v = one(); eq(says(v, { base: 8.9, last: 8.95 }), ''); ok(/trên 9,8/.test(says(v, { base: 8.9, last: 9.9 }))); ok(/giảm 10/.test(says(v, { base: 8.9, last: 8 })));
});
test('từ lúc viết tới nay: phần trăm, phiên đầu tiên đóng cửa qua mức sai, bỏ phiên chưa chốt', () => {
  const v = one({ at: '2026-12-21T09:00:00Z', day: '2026-12-21', close: 20, stop: 19 }), l = [['2026-12-18', 18], ['2026-12-21', 20], ['2026-12-22', 19.5], ['2026-12-23', 18.9], ['2026-12-24', 18.5], ['2026-12-28', 21]];
  const w = V.after(v, bars(l), 21, NOW, true); eq([w.k, w.base, +w.move.toFixed(6), w.n, w.hit, w.known], [1, 20, 5, 4, { day: '2026-12-23', close: 18.9 }, true]);
  eq(V.after(v, bars([l[1], ['2026-12-28', 18]]), 18, Date.parse('2026-12-28T05:00:00Z'), true).hit, null, 'trong phiên'); eq(V.after(v, bars([l[1], ['2026-12-28', 18]]), 18, NOW, true).hit.day, '2026-12-28'); eq(V.after(v, bars([l[1], ['2026-12-28', 18]]), 18, NOW, false).hit, null, 'coin chưa hết ngày');
  const half = V.after(v, bars(l.map((x) => [x[0], x[1] / 2])), 10.5, NOW, true); eq([half.k, half.base, +half.move.toFixed(6), half.hit.day], [0.5, 10, 5, '2026-12-23']); // chia tách 2:1 sau ngày viết
  const live = one({ at: '2026-12-22T03:00:00Z', day: '2026-12-22', close: 20.2, live: true, stop: 19.6, ref: { day: '2026-12-21', close: 20 } }), q = V.after(live, bars(l), 21, NOW, true); eq([q.base, q.hit.day, q.n], [20.2, '2026-12-22', 4]); eq(V.after(v, null, null, NOW, true), { k: 1, base: 20, move: null, n: 0, hit: null, known: false });
});
test('nhiều bài: mới trên cùng mở sẵn, bài cũ thu gọn theo thứ tự, có giá sau đó, mức sai, nút xóa hỏi lại', () => {
  const l = [one(), V.clean(S.note('HPG', S.chat(), 'chat')), one({ at: '2026-11-16T09:00:00Z', day: '2026-11-16', close: 20.5, stop: 19.5, stance: 'mua', lead: 'Bài cũ nhất.' })], b = bars([['2026-11-16', 20.5], ['2026-12-01', 19.3], ['2026-12-10', 18.9], ['2026-12-28', 17.8]]), h = V.html(l, ctx({ bars: b, more: 4, open: { [l[1].id]: true }, ask: l[2].id }));
  ok(/Bài trước \(6\)/.test(h) && /Xem thêm bài cũ \(4\)/.test(h)); eq(h.split('<details').length, 3); ok(h.indexOf('từ chat') < h.indexOf('Bài cũ nhất.') && h.indexOf('<details') > h.indexOf('<h3>Kết luận')); eq(h.split('" open>').length, 2);
  ok(/nay 17,8, −5,8%/.test(h) && /Đã qua mức sai 19,5 ngày 1\/12/.test(h) && /ngày 1\/12 đóng cửa 19,3/.test(h), h); ok(/Mức 19,6, chưa có phiên nào/.test(h)); ok(/Câu hỏi: Câu hỏi mẫu/.test(h) && /Đoạn trả lời mẫu hai/.test(h)); eq(h.split('data-ask="n').length, 3); eq(h.split('data-del="' + l[2].id).length, 2); ok(/Không lấy lại được/.test(h)); ok(!/Bài trước/.test(V.html([l[0]], ctx())));
});
test('bài đủ phần, đúng thứ tự, có giá lúc viết và số Xếp hạng', () => {
  const h = V.html([one()], ctx({ last: 18, others: [['VCB', 'VCB']] })), at = ['>Chờ<', 'Viết lúc 19:30 ngày 28/12/2026, khi giá 17,8', 'nay 18, +1,1%', '<h3>Kỹ thuật', '<h3>Cơ bản', '12 đến 50', '+40,4%', '100/1.400', 'Q3/2026', '<h3>Kết luận', 'sai khi', 'data-open="VCB"'].map((t) => { const i = h.indexOf(t); ok(i >= 0, t); return i; }); eq(at, at.slice().sort((a, b) => a - b)); eq(h.split('Đoạn mẫu một').length, 3); ok(!/jvw-old/.test(h));
});
test('chỉ số, coin, vàng: nói rõ chỉ có kỹ thuật; cổ phiếu thiếu phần cơ bản hoặc thiếu số thì ghi thiếu', () => {
  ok(/VNINDEX không có số Xếp hạng/.test(V.html([one({ fund: '', rank: null })], ctx({ symbol: 'VNINDEX', stock: false })))); const h = V.html([one({ fund: '', rank: null, miss: ['Số Xếp hạng cơ bản: không có mã'] })], ctx()); ok(/chưa viết phần cơ bản/.test(h) && /Còn thiếu: Số Xếp hạng/.test(h));
  ok(/chưa viết ý kiến cho HPG/.test(V.html([], ctx()))); ok(/chưa kèm ý kiến/.test(V.html([], ctx({ drawn: true }))));
});
test('mọi chữ từ máy chủ được thoát ký tự', () => {
  const x = '<img src=x onerror=1>', h = V.html([one({ lead: x, tech: x, fund: x, end: x, wrong: x, miss: [x], rank: { q: x, sector: x, sectorPos: x, pe: 1 } }), V.clean(S.note(x, S.chat({ ask: x, body: x, lead: x }), 'chat'))], ctx({ name: x, others: [['A', x]], price: () => x })); ok(!h.includes('<img'), h);
});
test('gắn vào tab: dấu chấm khi có bài mới, mở tab thì hết, hỏi quý một lần, đổi mã', async () => {
  const el = () => { const o = { hidden: true, innerHTML: '', dataset: {}, scrollTop: 5, on: {}, setAttribute: () => {}, addEventListener: (k, f) => { o.on[k] = f; }, querySelector: () => o.dot }; return o; };
  const tab = el(), pane = el(), dot = tab.dot = el(), subs = [], N = { HPG: [S.note('HPG', S.view())] }, gone = []; let sym = 'HPG', asked = 0, opened = null, ready = false, px = 17.8; pane.querySelector = () => null;
  VST.jarvis = { row: () => null, onChange: (f) => subs.push(f), written: () => Object.keys(N).concat('VCB'), ready: () => ready, newest: (s) => (N[s] ? N[s][0].at : ''), notes: (s) => (N[s] ? { list: N[s], total: N[s].length } : null), removeNote: async (s, id) => { gone.push(id); N[s] = N[s].filter((x) => x.id !== id); } }; VST.latestQuarter = async () => { asked++; return 'Q4/2026'; };
  const m = V.mount({ tab: tab, pane: pane, symbol: () => sym, last: () => px, daily: () => null, fmt: (s, v) => String(v), name: (s) => s, stock: () => true, vn: () => true, open: (s) => { opened = s; } }), press = (d) => pane.on.click({ target: { closest: () => ({ dataset: d }) } });
  eq([tab.hidden, dot.hidden, pane.innerHTML], [false, false, '']); m.setVisible(true); eq([dot.hidden, pane.scrollTop], [true, 0]); await new Promise((r) => setTimeout(r, 5)); ok(/Q4\/2026/.test(pane.innerHTML)); pane.scrollTop = 9; m.render(); eq([asked, pane.scrollTop], [1, 9]);
  m.setVisible(false); eq(dot.hidden, true); N.HPG = [S.note('HPG', S.view({ at: '2026-12-28T12:50:00Z' }))].concat(N.HPG); subs[0](); eq(dot.hidden, false); m.setVisible(true); eq(dot.hidden, true); const old = N.HPG[1].id;
  pane.on.toggle({ target: { dataset: { id: old }, open: true, isConnected: true } }); px = 18; m.render(); ok(pane.innerHTML.includes('data-id="' + old + '" open'), 'giá đổi vẫn giữ bài đang mở'); press({ ask: old }); ok(pane.innerHTML.includes('data-del="' + old)); eq(gone, []); press({ ask: '' }); ok(!pane.innerHTML.includes('data-del=')); press({ ask: old }); press({ del: old }); await new Promise((r) => setTimeout(r, 5)); eq([gone, /Bài trước/.test(pane.innerHTML)], [[old], false]);
  sym = 'FPT'; ready = false; m.render(); ok(/Đang tải/.test(pane.innerHTML)); ready = true; m.render(); ok(/chưa viết ý kiến cho FPT/.test(pane.innerHTML) && /data-open="HPG"/.test(pane.innerHTML)); press({ open: 'HPG' }); eq(opened, 'HPG');
});
(async () => { for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { fail++; console.log('✗ ' + n + '\n  ' + (e.stack || e).split('\n').slice(0, 3).join('\n  ')); } } console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.'); process.exit(fail ? 1 : 0); })();
