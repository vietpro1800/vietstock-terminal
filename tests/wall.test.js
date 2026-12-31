// Lưới ô Tổng quan (js/wall.js, js/overview-tiles.js): bố cục thuần, dựng lưới trên overview.html thật bằng DOM rút gọn, mặt ô từ số giả: node tests/wall.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), eq = assert.deepStrictEqual, G = globalThis;
const next = path.join(__dirname, 'next/overview.html'), html = fs.readFileSync(fs.existsSync(next) ? next : path.join(root, 'overview.html'), 'utf8');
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
G.matchMedia = () => ({ matches: false });
const wins = {}; G.addEventListener = (t, f) => { (wins[t] = wins[t] || []).push(f); };
let hist = 1; G.history = { get length() { return hist; }, pushState() { hist++; }, back() { (wins.popstate || []).forEach((f) => f()); } };
G.location = { search: '', hash: '' }; G.top = G;
const P = Object.getPrototypeOf(D.document.createElement('div'));
Object.defineProperty(P, 'offsetParent', { get() { return this.parentElement; } });
D.document.documentElement.style.setProperty = () => {};
delete require.cache[require.resolve('../js/wall.js')];
require('../js/wall.js'); require('../js/overview-tiles.js');
VST.news.timeAgo = () => '5 phút trước'; // thật: js/news.js khi có document
const $ = (id) => D.document.getElementById(id), T = VST.overviewTiles, day = 86400;
const bars = (n, f) => Array.from({ length: n }, (x, i) => ({ time: 1798000000 + i * day, close: f(i), open: f(i), high: f(i), low: f(i), volume: 1 }));
const state = { news: null, feed: [], radarSyms: [], fRows: null, turn: null, lastLoad: 0 }, B = {}, cards = {
  health: {}, fear: {}, timing: { last: () => null }, ma: { data: null }, breadth: {}, sector: { days: [] }, flow: {}, val: {}, rs: {}, bulletin: {}, insider: { p: { days: 30 } } };
let liq = null, by = null, ran = [];
const tiles = T.build({ $, state, sparkDays: 60, indices: [{ symbol: 'VNINDEX', name: 'VN-Index' }, { symbol: 'VN30', name: 'VN30' }, { symbol: 'UPCOM', name: 'UPCoM' }], bars: (s) => B[s], cards, by: () => by, liquidity: () => liq,
  hot: () => [{ symbol: 'HPG', pct: 0.012 }], sess: () => ({ live: false }), run: { motion: () => ran.push('phim'), report: () => ran.push('báo cáo') } });
const W = new VST.Wall({ root: $('ov-wall'), sheet: $('ov-sheet'), groups: T.GROUPS, tiles, prefKey: 'k', phone: () => false });
const tile = (id) => $('ov-wall').querySelector('.tw-tile[data-id="' + id + '"]'), txt = (id) => tile(id).querySelector('.tw-face').textContent;

test('mọi thẻ thị trường của trang đều thành ô, không thẻ nào bị bỏ sót', () => {
  const sections = D.document.querySelectorAll('.ov-mkt').filter((e) => e.classList.contains('ov-tile'));
  eq(sections.length, 18);
  sections.forEach((s) => assert(s.dataset.tile && s.closest('.tws-body'), s.className));
  eq(new Set(tiles.map((t) => t.id)).size, 21);
  assert(!html.includes('ov-shortcuts'));
});
test('chưa có số: ô ghi đang tải hoặc Chưa có số, không tự đặt số', () => {
  tiles.forEach((t) => { if (t.id !== 'radar') assert(!/\d/.test(txt(t.id).replace(t.title, '')), t.id + ': ' + txt(t.id)); });
  eq(tile('so-hai').querySelectorAll('.skeleton').length, 2);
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
test('bấm ô thì mở đúng thẻ, Back và Esc đóng, nút việc chạy mà không mở ô', () => {
  tile('so-hai').querySelector('.tw-hit').click();
  eq(W.current, 'so-hai'); eq($('ov-sheet').hidden, false); eq(D.document.querySelector('.is-open').dataset.tile, 'so-hai'); eq(hist, 2);
  wins.popstate.forEach((f) => f());
  eq(W.current, null); eq($('ov-sheet').hidden, true); eq(D.document.querySelector('.is-open'), null);
  W.open('nhip'); W.step(1); assert(W.current && W.current !== 'nhip'); D.document.root.dispatch('keydown', { key: 'Escape' }); eq(W.current, null);
  W.open('ma'); W.close({ now: true }); eq($('ov-sheet').hidden, true);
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
test('hình nhỏ: cột âm dương nằm hai bên đường 0, thiếu số thì để trống chỗ đó', () => {
  const s = T._.bars([10, null, -10]);
  eq((s.match(/<rect/g) || []).length, 2); assert(/class="up".*y="2.00" height="28.00".*class="down now".*y="30.00" height="28.00"/.test(s), s);
  eq(T._.bars([1]), ''); eq(T._.signed(-0.001, 2), '0,00');
});
console.log(pass + ' đạt, ' + fail + ' lỗi'); process.exit(fail ? 1 : 0);
