// Kiểm thử tab Ý kiến Jarvis (js/jarvis-view.js): node tests/jarvis-view.test.js
const path = require('path'), ROOT = path.join(__dirname, '..'), store = {};
globalThis.window = globalThis; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const V = require(path.join(ROOT, 'js/jarvis-view.js')), S = require('./jarvis-sample.js'), NOW = Date.parse('2026-12-28T13:00:00Z'); let pass = 0, fail = 0; const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }, ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const one = (o, at) => V.clean({ at: at || S.view(o).at, view: S.view(o) }), ctx = (o) => Object.assign({ now: NOW, last: 17.8, symbol: 'HPG', stock: true }, o), says = (v, c) => V.stale(v, ctx(c)).map((x) => x.text).join(' | ');

test('đọc bài: thiếu, hỏng thì null; số lạ bỏ, chữ giữ', () => {
  [null, {}, { view: {} }, { view: S.view({ stance: 'x' }) }, { view: S.view({ close: 0 }) }, { view: S.view({ at: 'hôm qua' }) }].forEach((l) => eq(V.clean(l), null)); const v = one({ stop: 'x', rank: { fair: 'abc', pe: 5, q: 'Q3/2026' }, miss: [1, 'thiếu'], q: undefined }); eq([v.stop, v.rank.fair, v.rank.pe, v.miss, v.q], [null, null, 5, ['thiếu'], 'Q3/2026']);
});
test('mới viết thì không báo cũ; giá đi xa, qua mức sai, quý mới, quá lâu, bản vẽ mới hơn thì báo', () => {
  const v = one(); eq(says(v), ''); eq(says(v, { last: 18.9, quarter: 'Q3/2026' }), ''); ok(/tăng 9%/.test(says(v, { last: 19.4 }))); ok(/giảm 10,1%/.test(says(v, { last: 16 })));
  const hit = V.stale(v, ctx({ last: 19.7 })); ok(hit[0].hard && /trên 19,6/.test(hit[0].text)); ok(/dưới 17/.test(says(one({ stop: 17 }), { last: 16.9 }))); eq(says(one({ stop: 17 }), { last: 17.1 }), '');
  ok(/Q4\/2026.*Q3\/2026/.test(says(v, { quarter: 'Q4/2026' }))); ok(/Q1\/2027/.test(says(v, { quarter: 'Q1/2027' }))); eq(says(v, { quarter: 'Q2/2026' }), ''); ok(/11 ngày/.test(says(v, { now: NOW + 11 * 86400000 }))); ok(/mới hơn bài/.test(says(one({}, '2026-12-28T14:00:00Z'))));
});
test('giá điều chỉnh cổ tức, chia tách sau ngày viết: so theo dãy nến mới, không báo nhầm', () => {
  const v = one(); eq(says(v, { base: 8.9, last: 8.95 }), ''); ok(/trên 9,8/.test(says(v, { base: 8.9, last: 9.9 }))); ok(/giảm 10/.test(says(v, { base: 8.9, last: 8 })));
});
test('bài đủ phần, đúng thứ tự, có giá lúc viết và số Xếp hạng', () => {
  const h = V.html(one(), ctx({ last: 18, others: [['VCB', 'VCB']] })), at = ['>Chờ<', 'Viết lúc 19:30 ngày 28/12/2026, khi giá 17,8', 'Giá nay 18, +1,1%', '<h3>Kỹ thuật', '<h3>Cơ bản', '12 đến 50', '+40,4%', '100/1.400', 'Q3/2026', '<h3>Kết luận', 'sai khi', 'data-open="VCB"'].map((t) => { const i = h.indexOf(t); ok(i >= 0, t); return i; }); eq(at, at.slice().sort((a, b) => a - b)); eq(h.split('Đoạn mẫu một').length, 3); ok(!/jvw-old/.test(h));
});
test('chỉ số, coin, vàng: nói rõ chỉ có kỹ thuật; cổ phiếu thiếu phần cơ bản hoặc thiếu số thì ghi thiếu', () => {
  ok(/VNINDEX không có số Xếp hạng/.test(V.html(one({ fund: '', rank: null }), ctx({ symbol: 'VNINDEX', stock: false })))); const h = V.html(one({ fund: '', rank: null, miss: ['Số Xếp hạng cơ bản: không có mã'] }), ctx()); ok(/chưa viết phần cơ bản/.test(h) && /Còn thiếu: Số Xếp hạng/.test(h));
  ok(/chưa viết ý kiến cho HPG/.test(V.html(null, ctx()))); ok(/chưa kèm ý kiến/.test(V.html(null, ctx({ drawn: true }))));
});
test('mọi chữ từ máy chủ được thoát ký tự', () => {
  const x = '<img src=x onerror=1>', h = V.html(one({ lead: x, tech: x, fund: x, end: x, wrong: x, miss: [x], rank: { q: x, sector: x, sectorPos: x, pe: 1 } }), ctx({ name: x, others: [['A', x]], price: () => x })); ok(!h.includes('<img'), h);
});
test('gắn vào tab: dấu chấm khi có bài mới, mở tab thì hết, hỏi quý một lần, đổi mã', async () => {
  const el = () => { const o = { hidden: true, innerHTML: '', dataset: {}, scrollTop: 5, on: {}, setAttribute: () => {}, addEventListener: (k, f) => { o.on[k] = f; }, querySelector: () => o.dot }; return o; };
  const tab = el(), pane = el(), dot = tab.dot = el(), rows = { HPG: S.row('HPG', S.view()) }, subs = []; let sym = 'HPG', asked = 0, opened = null, ready = false;
  VST.jarvis = { row: (s) => rows[s] || null, onChange: (f) => subs.push(f), written: () => Object.keys(rows).concat('VCB'), ready: () => ready }; VST.latestQuarter = async () => { asked++; return 'Q4/2026'; };
  const m = V.mount({ tab: tab, pane: pane, symbol: () => sym, price: () => ({ last: 17.8, base: 17.8 }), fmt: (s, v) => String(v), name: (s) => s, stock: () => true, open: (s) => { opened = s; } });
  eq([tab.hidden, dot.hidden, pane.innerHTML], [false, false, '']); m.setVisible(true); eq([dot.hidden, pane.scrollTop], [true, 0]); await new Promise((r) => setTimeout(r, 5)); ok(/Q4\/2026/.test(pane.innerHTML)); pane.scrollTop = 9; m.render(); eq([asked, pane.scrollTop], [1, 9]);
  m.setVisible(false); eq(dot.hidden, true); rows.HPG = S.row('HPG', S.view({ at: '2026-12-28T12:50:00Z' })); subs[0](); eq(dot.hidden, false);
  sym = 'FPT'; m.setVisible(true); ok(/Đang tải/.test(pane.innerHTML)); ready = true; m.render(); ok(/chưa viết ý kiến cho FPT/.test(pane.innerHTML) && /data-open="HPG"/.test(pane.innerHTML)); pane.on.click({ target: { closest: () => ({ dataset: { open: 'HPG' } }) } }); eq(opened, 'HPG');
});
(async () => { for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { fail++; console.log('✗ ' + n + '\n  ' + (e.stack || e).split('\n').slice(0, 3).join('\n  ')); } } console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.'); process.exit(fail ? 1 : 0); })();
