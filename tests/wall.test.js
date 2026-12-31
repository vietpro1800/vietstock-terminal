// Lưới ô Tổng quan (js/wall.js, js/overview-tiles.js): bố cục thuần, dựng lưới trên overview.html thật bằng DOM rút gọn, mặt ô từ số giả: node tests/wall.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), eq = assert.deepStrictEqual, G = globalThis;
const html = fs.readFileSync(path.join(root, 'overview.html'), 'utf8');
const D = require('./mini-dom')(html);
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
G.window = G;
G.VST = { config: {} };
['config', 'exchanges', 'universe', 'heatmap', 'overview', 'flow', 'turnover', 'ma-breadth', 'fear-greed', 'pe-bands', 'rs-rating', 'sector-flow', 'news'].forEach((f) => require(path.join(root, 'js', f + '.js')));
require(path.join(root, 'js/wall.js')); // chưa có document: chỉ phần thuần
const L = VST.wallLayout;

// ---------- Bố cục ----------
const GS = [{ id: 'a', name: 'A', col: 0 }, { id: 'b', name: 'B', col: 1 }];
const TS = [{ id: '1', group: 'a', size: ['l', 'w'] }, { id: '2', group: 'a', size: ['s', 's'] }, { id: '3', group: 'a', size: ['w', 's'] }, { id: '4', group: 'b', size: ['s', 's'] }];
test('bố cục gốc theo máy tính và điện thoại', () => {
  eq(L.base(TS, GS, false), { groups: [['pin', []], ['a', ['1', '2', '3']], ['b', ['4']]], size: { 1: 'l', 2: 's', 3: 'w', 4: 's' } });
  eq(L.base(TS, GS, true).size['1'], 'w');
});
test('ghim, bỏ ghim về đúng chỗ cũ, đổi chỗ, đổi cỡ; không sửa bản gốc', () => {
  const b = L.base(TS, GS, false), s = JSON.stringify(b);
  const p = L.pin(b, '2');
  eq(p.groups, [['pin', ['2']], ['a', ['1', '3']], ['b', ['4']]]);
  eq(L.unpin(p, '2', TS).groups, b.groups);
  eq(L.move(b, '4', 'a', '2').groups, [['pin', []], ['a', ['1', '4', '2', '3']], ['b', []]]);
  eq(L.move(b, '1', 'a', null).groups[1][1], ['2', '3', '1']);
  eq(L.move(b, '1', 'lạ', null), b);
  eq(['s', 'w', 'l', 's'].map((x, i) => [1, 2, 3].slice(0, i).reduce((l) => L.nextSize(l, '2'), b).size['2']), ['s', 'w', 'l', 's']);
  eq(JSON.stringify(b), s);
});
test('đọc bản đã lưu: bỏ ô lạ, ô trùng, nhóm lạ; ô mới về nhóm gốc', () => {
  const l = L.clean({ groups: [['pin', ['3', '3', 'zz']], ['b', ['1', '4']], ['cũ', ['2']]], size: { 1: 's', 2: 'to', zz: 's' } }, TS, GS, false);
  eq(l.groups, [['pin', ['3']], ['a', ['2']], ['b', ['1', '4']]]);
  eq(l.size, { 1: 's', 2: 's', 3: 'w', 4: 's' });
  [null, {}, { groups: 'x' }, { groups: [null, ['a']] }].forEach((x) => eq(L.flat(L.clean(x, TS, GS, false)).sort(), ['1', '2', '3', '4']));
});

// ---------- Giao diện trên overview.html thật ----------
G.document = D.document; G.localStorage = D.localStorage; G.innerWidth = 1400; G.innerHeight = 900;
G.scrollBy = () => {}; G.dispatchEvent = (e) => { (wins[e.type] || []).forEach((f) => f(e)); }; G.Event = G.Event || class { constructor(t) { this.type = t; } };
G.matchMedia = () => ({ matches: false });
const wins = {}; G.addEventListener = (t, f) => { (wins[t] = wins[t] || []).push(f); };
let hist = 1; G.history = { get length() { return hist; }, pushState() { hist++; }, back() { (wins.popstate || []).forEach((f) => f()); } };
G.location = { search: '', hash: '' }; G.top = G;
const P = Object.getPrototypeOf(D.document.createElement('div'));
Object.defineProperty(P, 'offsetParent', { get() { return this.parentElement; } });
D.document.documentElement.style.setProperty = () => {};
delete require.cache[require.resolve('../js/wall.js')];
require('../js/wall.js'); require('../js/overview-tiles.js'); require('../js/overview-symbol-tiles.js');
VST.news.timeAgo = () => '5 phút trước'; // thật: js/news.js khi có document
const $ = (id) => D.document.getElementById(id), T = VST.overviewTiles, day = 86400;
const bars = (n, f) => Array.from({ length: n }, (x, i) => ({ time: 1798000000 + i * day, close: f(i), open: f(i), high: f(i), low: f(i), volume: 1 }));
const state = { news: null, feed: [], radarSyms: [], fRows: null, turn: null, lastLoad: 0 }, B = {}, cards = {
  health: {}, fear: {}, timing: { last: () => null }, ma: { data: null }, breadth: {}, sector: { days: [] }, flow: {}, val: {}, rs: {}, bulletin: {}, insider: { p: { days: 30 } } };
let liq = null, by = null, ran = [];
const tiles = T.build({ $, state, sparkDays: 60, indices: [{ symbol: 'VNINDEX', name: 'VN-Index' }, { symbol: 'VN30', name: 'VN30' }, { symbol: 'UPCOM', name: 'UPCoM' }], bars: (s) => B[s], cards, by: () => by, liquidity: () => liq,
  hot: () => [{ symbol: 'HPG', pct: 0.012 }], sess: () => ({ live: false }), run: { motion: () => ran.push('phim'), report: () => ran.push('báo cáo') } });
const W = new VST.Wall({ root: $('ov-wall'), groups: T.GROUPS, tiles, prefKey: 'k', phone: () => false });
const tile = (id) => $('ov-wall').querySelector('.tw-tile[data-id="' + id + '"]'), txt = (id) => tile(id).querySelector('.tw-face').textContent;

test('mọi thẻ thị trường của trang đều thành ô, không thẻ nào bị bỏ sót', () => {
  const sections = D.document.querySelectorAll('.ov-mkt').filter((e) => e.classList.contains('ov-tile'));
  eq(sections.length, 18);
  sections.forEach((s) => assert(s.dataset.tile && s.closest('.tw-tile').dataset.id === s.dataset.tile, s.className));
  eq(new Set(tiles.map((t) => t.id)).size, 21);
  assert(!html.includes('ov-shortcuts'));
});
test('chưa có số: ô ghi đang tải hoặc Chưa có số, không tự đặt số', () => {
  tiles.forEach((t) => { if (t.id !== 'radar') assert(!/\d/.test(txt(t.id).replace(t.title, '')), t.id + ': ' + txt(t.id)); });
  eq(tile('so-hai').querySelectorAll('.tw-face .skeleton').length, 2);
  $('ov-fg').innerHTML = '<p class="state-msg is-error">Nguồn lỗi</p>'; W.refresh(['so-hai']);
  assert(txt('so-hai').includes('Chưa có số')); eq(tile('so-hai').title, 'Nguồn lỗi');
});
test('có số: mặt ô đúng số, đúng dấu, đúng đơn vị', () => {
  B.VNINDEX = bars(70, (i) => 1700 + i); state.lastLoad = 1;
  cards.health.res = { zone: { id: 'cool', label: 'Yếu', alloc: '20–40%' }, last: { score: 37 }, days: [{ score: 30 }, { score: 37 }] };
  by = { hose: { up: 210, down: 120, flat: 60, ceil: 5, floor: 1, total: 390 }, upcom: { up: 1, down: 1, flat: 0, ceil: 0, floor: 0, total: 2 } };
  liq = { today: 21.5e12, ratio: 1.31, share: 1, approx: false };
  state.fRows = [1, -2, 3, -4, -5.5].map((x, i) => ({ net: x * 1e11, time: 1798000000 + i * day }));
  state.impactTop = { ix: 'VNINDEX', up: [{ symbol: 'VCB', points: 1.2 }], down: [{ symbol: 'VIC', points: -3.4 }] };
  cards.flow.agg = [{ sector: 'Ngân hàng', value: 6e12, pct: 0.8 }, { sector: 'Chứng khoán', value: 3e12, pct: -1.2 }];
  state.turn = { daily: Array.from({ length: 30 }, (x, i) => ({ date: '2026-12-' + String(i + 1).padStart(2, '0'), ratio: 0.003, value: 1, cap: 1 })) };
  cards.val.res = { current: 13.24, mean: 14, sd: 1, enough: true, points: [{ mult: 12 }, { mult: 13.24 }] }; cards.val.metric = 'pe'; cards.val.span = '10Y';
  cards.rs.res = { rows: [{ symbol: 'GEX', rs: 99, value: 1e10, r63: 1, ex: 'hose' }, { symbol: 'VIX', rs: 98, value: 1e10, r63: 1, ex: 'hose' }] };
  cards.bulletin.b = { headline: 'VN-Index tăng nhẹ', date: '2026-12-30' };
  state.news = [{ title: 'Tin <b>một</b>', time: 1798000000, source: 'X' }];
  cards.insider.rows = [{ s: 'ACB' }, { s: 'FPT', side: 'buy', reg: 1e6 }]; VST.InsiderCard = { what: () => 'Đăng ký mua 1 triệu' };
  W.refresh();
  assert(/^VN-Index1\.769,00\+1,00 \(\+0,06%\)$/.test(txt('ix-VNINDEX')), txt('ix-VNINDEX'));
  assert(txt('nhiet-ke').includes('37/100') && txt('nhiet-ke').includes('Yếu'));
  assert(txt('do-rong').includes('▲210 ▼120') && txt('do-rong').includes('60 mã đứng giá, 5 trần, 1 sàn'));
  assert(txt('noi-bat').includes('21.500 tỷ') && txt('noi-bat').includes('× 1,31 TB20') && txt('noi-bat').includes('HPG+1,20%'));
  assert(txt('khoi-ngoai').includes('−550 tỷ') && txt('khoi-ngoai').includes('5 phiên −750 tỷ'), txt('khoi-ngoai'));
  assert(txt('tac-dong').includes('VIC −3,40') && txt('tac-dong').includes('đè mạnh nhất'));
  assert(txt('nganh').includes('6.000 tỷ, +0,80%'));
  assert(txt('vong-quay').includes('0,30%'));
  assert(txt('dinh-gia').includes('13,2 P/E') && txt('dinh-gia').includes('trung bình 14,0 (10 năm)'), txt('dinh-gia'));
  assert(txt('rs').includes('GEX 99') && txt('rs').includes('VIX98'));
  assert(txt('tin').includes('Tin <b>một</b>'), 'tiêu đề tin phải là chữ thuần');
  assert(txt('lanh-dao').includes('FPTĐăng ký mua 1 triệu'));
  eq(tile('ix-VNINDEX').getAttribute('href') || tile('ix-VNINDEX').href, 'dashboard.html?symbol=VNINDEX');
  // Mọi cỡ ô đều vẽ được (đổi cỡ khi sắp xếp).
  tiles.forEach((t) => ['s', 'w', 'l'].forEach((z) => t.face(z)));
});
test('bấm ô thì chính ô đó nở ra tại chỗ; bấm lại, bấm ô khác, Back và Esc đều thu lại', () => {
  const open = () => D.document.querySelectorAll('.tw-tile.is-open').map((e) => e.dataset.id);
  assert(!html.includes('ov-sheet'));
  tile('so-hai').querySelector('.tw-hit').click();
  eq(W.current, 'so-hai'); eq(open(), ['so-hai']); eq(hist, 2); eq(tile('so-hai').querySelector('.tw-hit').getAttribute('aria-expanded'), 'true');
  tile('nhip').querySelector('.tw-hit').click(); eq(open(), ['nhip']); eq(hist, 2); // đổi ô: ô cũ thu lại, không thêm mốc Back
  $('ov-mtm').click(); eq(W.current, 'nhip'); // bấm trong thẻ đang mở không thu ô
  wins.popstate.forEach((f) => f()); eq(W.current, null); eq(open(), []);
  W.open('nhip'); tile('nhip').querySelector('.tw-hit').click(); eq(W.current, null); eq(tile('nhip').querySelector('.tw-hit').getAttribute('aria-expanded'), 'false');
  W.open('nhip'); D.document.root.dispatch('keydown', { key: 'Escape', target: D.document.body }); eq(W.current, null);
  W.open('ma'); W.edit(true); eq(open(), []); W.edit(false);
  tile('ban-tin').querySelector('[data-act="0"]').click(); tile('ban-tin').querySelector('[data-act="1"]').click();
  eq(ran, ['phim', 'báo cáo']); eq(W.current, null);
});
test('sắp xếp: ghim, đổi cỡ, lưu lại, về mặc định; đang sắp xếp thì bấm ô không mở', () => {
  W.edit(true);
  tile('radar').querySelector('[data-ctl="pin"]').click(); tile('radar').querySelector('[data-ctl="size"]').click(); tile('ma').querySelector('.tw-hit').click();
  eq(W.current, null); eq(tile('radar').closest('.tw-group').dataset.g, 'pin'); eq(tile('radar').dataset.size, 'w');
  const s = JSON.parse(D.mem.k); eq(s.groups[0], ['pin', ['radar']]); eq(s.size.radar, 'w');
  W.reset(); eq(tile('radar').closest('.tw-group').dataset.g, 'dong-tien'); assert(!('k' in D.mem)); W.edit(false);
  eq($('ov-wall').querySelector('.tw-group[data-g="pin"]').hidden, true);
});

// ---------- Tổng quan một mã ----------
const sym = { symbol: null, k: 'stock', kind() { return this.k; }, period: '6m', cfg: { backtest: { indexSymbol: 'VNINDEX' } }, quote() { return VST.overview.quote(this.bars); }, turnDaily: () => [], flowList: () => [], o: { strategies: [] }, tapeList: [] };
const cw = { rows: null }, sn = { res: null };
const ST = VST.symbolTiles.build({ $, view: sym, cw, insider: { rows: null }, snow: sn });
$('ov-s-cw').hidden = true;
const SW = new VST.Wall({ root: $('ov-s-wall'), groups: VST.symbolTiles.GROUPS, tiles: ST, prefKey: 'k2', phone: () => false });
const st = (id) => $('ov-s-wall').querySelector('.tw-tile[data-id="' + id + '"]'), sx = (id) => st(id).querySelector('.tw-face').textContent;
test('mọi thẻ của trang từng mã đều thành ô, kể cả thẻ Giá (đứng đầu, kéo và đổi cỡ như ô khác)', () => {
  const l = D.document.querySelectorAll('#ov-sym section').filter((e) => e.classList.contains('ov-tile'));
  eq(l.length, 19); eq(SW.layout.groups[1][1][0], 'gia-ma'); assert(!/ov-s-head|Báo cáo 1 trang/.test(fs.readFileSync(path.join(root, 'js/overview-page.js'), 'utf8') + $('ov-sym').querySelector('.ov-s-actions').textContent)); l.forEach((s) => assert(s.closest('.tw-tile') && s.closest('.tw-tile').dataset.id === s.dataset.tile, s.className));
  eq(new Set(ST.map((t) => t.id)).size, 19); assert(!ST.some((t) => tiles.some((x) => x.id === t.id)), 'id ô hai trang không trùng');
});
test('từng mã: chưa có số thì không tự đặt số; có số thì đúng số', () => {
  sym.symbol = 'HPG'; SW.sync();
  ST.forEach((t) => assert(!/\d/.test(sx(t.id).replace(t.title, '')), t.id + ': ' + sx(t.id)));
  sym.bars = bars(400, (i) => 20 + i * 0.01); sym.index = { bars: bars(400, () => 1700) };
  sym.fl = Object.assign(VST.overview.flow([{ price: 24, vol: 1e6, side: 'M' }, { price: 24, vol: 5e5, side: 'B' }], { big: 1e9, huge: 5e9 }), { day: '2026-12-30' });
  sym.fund = { ratio: { roe: 0.142, shares: 7.6e9, dividendYield: 0.01 }, val: { pe: 12.34, pb: 1.51 } };
  sym.peers = { rows: [{ symbol: 'HPG', roe: 0.142 }], rank: 1, count: 12, sector: 'Thép' };
  sym.cs = { verdict: 'THEO DÕI', cards: [{ label: 'QUÉT', score: 0.5 }, { label: 'TỔNG HỢP', score: 0.62 }] }; sym.sigs = [];
  sn.res = { forSymbol: 'HPG', total: 18, level: 4, known: 25, max: 30, axes: [{ full: 'Định giá', known: 6, score: 4 }] };
  SW.refresh();
  assert(sx('hieu-suat').includes('VN-Index 0,0%'), sx('hieu-suat')); assert(/^Biểu đồ giá\+\d+,\d\d%6 tháng, cao 23,99/.test(sx('gia')), sx('gia'));
  assert(sx('dong-tien-ma').includes('+12 tỷ') && sx('dong-tien-ma').includes('mua chủ động ròng, phiên 30/12'), sx('dong-tien-ma'));
  assert(sx('chi-so').includes('12,3 P/E') && sx('chi-so').includes('P/B 1,51') && sx('chi-so').includes('14,2%'), sx('chi-so'));
  assert(sx('cung-nganh').includes('1/12')); assert(sx('hoi-chan').includes('Theo dõi') && sx('hoi-chan').includes('62/100')); assert(sx('bong-tuyet').includes('18/30')); assert(sx('tin-hieu').includes('Chưa có'));
  sn.res.forSymbol = 'VCB'; SW.refresh(); assert(!sx('bong-tuyet').includes('18'), 'số của mã cũ không được ở lại');
  ST.forEach((t) => ['s', 'w', 'l'].forEach((z) => t.face(z)));
});
test('ô giá: giá, mức giá trong phiên và ba nút trên ô; nút chạy việc của nó, không mở ô; bố cục đã lưu thì ô giá chen vào đầu nhóm, ô khác giữ chỗ', () => {
  sym.stats = [['Tham chiếu', '23,98', 'ref'], ['Trần', '25,65', 'ceil'], ['Sàn', '22,35', 'floor'], ['Mở cửa', '24,00', 'up'], ['Cao', '24,10', 'up'], ['Thấp', '23,90', 'down']]; sym.vol = { vol: 2.34e7, ratio: 0.82 };
  $('ov-s-info').textContent = 'Hòa Phát · HOSE'; SW.refresh(['gia-ma']);
  const e = st('gia-ma'); assert(/^HPG Hòa Phát · HOSE23,99\+0,01/.test(sx('gia-ma')), sx('gia-ma'));
  ['KL 23,40 tr, bằng 0,82 lần', 'TC23,98', 'Trần25,65', 'Sàn22,35', 'Mở24,00', 'Cao24,10', 'Thấp23,90'].forEach((x) => assert(sx('gia-ma').includes(x), x));
  eq(e.querySelectorAll('.tw-acts button').map((b) => b.textContent), ['Đồ thị kỹ thuật', '▶ Bản tin', 'Báo cáo kỹ thuật']);
  const hit = []; ['ov-s-chart-link', 'ov-s-motion', 'ov-s-report'].forEach((id) => { $(id).hidden = false; $(id).addEventListener('click', () => hit.push(id)); });
  SW.refresh(['gia-ma']); e.querySelectorAll('.tw-acts button').forEach((b) => b.click()); eq(hit, ['ov-s-chart-link', 'ov-s-motion', 'ov-s-report']); eq(SW.current, null);
  $('ov-s-motion').hidden = true; SW.refresh(['gia-ma']); eq(e.querySelectorAll('.tw-acts button').map((b) => b.hidden), [false, true, false]);
  const old = L.base(ST.filter((t) => t.id !== 'gia-ma'), VST.symbolTiles.GROUPS, false), saved = L.nextSize(L.pin(L.move(old, 'tin-hieu', 'ky-thuat', 'gia'), 'so-lenh'), 'gia'), now = L.clean(saved, ST, VST.symbolTiles.GROUPS, false);
  eq(now.groups[0], ['pin', ['so-lenh']]); eq(now.groups[1][1], ['gia-ma'].concat(saved.groups[1][1])); eq(now.size.gia, saved.size.gia); eq(now.size['gia-ma'], 'l');
  sym.stats = null; SW.refresh(['gia-ma']); assert(!/\d/.test(sx('gia-ma')) && sx('gia-ma').includes('Chưa có số'), sx('gia-ma'));
});
test('trang chỉ số: cột phải gần trống thì bỏ chia hai cột, nhóm một ô rộng cả nhóm; mã cổ phiếu vẫn hai cột', () => {
  eq([[['l', 'l', 'w', 'w', 's', 's', 's', 's'], 4], [['l', 'l', 'w', 'w', 's', 's', 's', 's'], 8], [['s'], 4], [[], 4]].map((x) => L.rowsOf(x[0], x[1])), [4, 2, 1, 0]);
  const c = SW.o.root.querySelector('.tw-cols'), k = sym.k; sym.k = 'stock'; SW.sync(); eq(c.classList.contains('is-flat'), false);
  sym.k = 'index'; SW.sync(); eq(c.classList.contains('is-flat'), true); eq(c.querySelector('[data-g="ky-thuat"]').classList.contains('is-full'), true); sym.k = k; SW.sync();
});
test('từng mã: thẻ không áp dụng thì ẩn ô, ô đang mở bị ẩn thì tự thu', () => {
  eq(st('chung-quyen').hidden, true); $('ov-s-cw').hidden = false; SW.sync(); eq(st('chung-quyen').hidden, false);
  SW.open('chi-so'); eq(SW.current, 'chi-so'); sym.k = 'index'; SW.sync(); eq(SW.current, null);
  eq(['chi-so', 'so-lenh', 'dinh-gia-ma', 'gia', 'tin-ma'].map((id) => st(id).hidden), [true, true, true, false, false]);
});
test('một ô mở: các ô còn lại chảy theo hàng ngang quanh nó, không chồng nhau, không để chỗ trống, ở cả hai trang và mọi cỡ màn', () => {
  const pages = [[tiles, T.GROUPS], [ST, VST.symbolTiles.GROUPS], [ST.filter((t) => ['gia-ma', 'gia', 'hieu-suat', 'bien-do', 'so-hai-ma', 'hoi-chan', 'mau-hinh', 'tin-hieu', 'dong-tien-ma', 'dinh-gia-ma', 'tin-ma'].includes(t.id)), VST.symbolTiles.GROUPS]];
  pages.forEach((pg) => [8, 4, 2].forEach((cols) => [1, 2, 3, 4, 5, 6, 7].forEach((h) => {
    const l = L.base(pg[0], pg[1], cols === 2), half = (g) => (cols > 4 && g !== 'pin' ? pg[1].find((x) => x.id === g).col : null), rest = L.rest(l, cols, half, () => true), n = cols > 2 ? cols / 2 : 2;
    eq(rest.length, pg[0].length);
    rest.forEach((me) => {
      const f = L.choose(rest.filter((p) => p !== me), cols, me.x < n ? 0 : n, n, h > 2 ? [h, h + 1] : [h], (r) => Math.abs(r - me.y)), seen = {}, why = [cols, h, me.id].join(' ');
      f.at.concat({ id: '*', x: f.x, y: f.r, w: f.n, h: f.h }).forEach((p) => { for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) { assert(!seen[x + ',' + y], 'chồng ' + why); assert(x < cols, why); seen[x + ',' + y] = p.id; } });
      eq(Object.keys(seen).length, cols * f.rows, 'còn chỗ trống: ' + why);
      eq(f.at.length, rest.length - 1); eq(f.gaps, 0);
    });
  })));
});
test('mở ô ở nửa phải, đủ chỗ thì các ô phía trên giữ nguyên, ô ở hàng cuối tự dời lên để hai bên đều đầy', () => {
  const l = L.base(tiles, T.GROUPS, false), rest = L.rest(l, 8, (g) => (g === 'pin' ? null : T.GROUPS.find((x) => x.id === g).col), () => true), at = (id) => rest.find((p) => p.id === id);
  eq([at('ix-VNINDEX').x, at('nhiet-ke').x, at('nhip').y], [0, 4, 1]);
  const open = (id, h) => { const me = at(id); return L.choose(rest.filter((p) => p !== me), 8, me.x < 4 ? 0 : 4, 4, [h], (r) => Math.abs(r - me.y)); };
  const a = open('ma', 4); eq([a.x, a.n, a.r], [4, 4, 1]); ['ix-VNINDEX', 'ix-VN30', 'nhiet-ke', 'so-hai', 'do-rong'].forEach((id) => { const p = a.at.find((q) => q.id === id); eq([p.x, p.y], [at(id).x, at(id).y], id); });
  const b = open('lanh-dao', 6); assert(b.r < at('lanh-dao').y && b.x === 4 && b.r + b.h <= b.rows);
});
test('hình nhỏ: cột âm dương nằm hai bên đường 0, thiếu số thì để trống chỗ đó', () => {
  const s = T._.bars([10, null, -10]);
  eq((s.match(/<rect/g) || []).length, 2); assert(/class="up".*y="2.00" height="28.00".*class="down now".*y="30.00" height="28.00"/.test(s), s);
  eq(T._.bars([1]), ''); eq(T._.signed(-0.001, 2), '0,00');
});
console.log(pass + ' đạt, ' + fail + ' lỗi'); process.exit(fail ? 1 : 0);
