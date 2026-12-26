// Khối Hàng hóa của trang Vĩ mô: node tests/commodity.test.js
// js/commodity.js (danh mục, đọc số, thay đổi) và supabase/functions/vst-macro/pink.ts (đọc file giá tháng của World Bank).
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
['config', 'macro', 'commodity', 'universe'].forEach((f) => (0, eval)(fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8')));
const C = VST.commodity;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n  ')); } }
function ok(c, m) { if (!c) throw new Error(m || 'sai'); }
function eq(a, b, m) { if (a !== b) throw new Error((m || 'khác') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, (m || '') + ' ' + a + ' ≠ ' + b);

(async function () {
  const pk = await import(pathToFileURL(path.join(ROOT, 'supabase', 'functions', 'vst-macro', 'pink.ts')).href).catch(() => null);
  const st = await import(pathToFileURL(path.join(ROOT, 'supabase', 'functions', 'vst-macro', 'store.ts')).href).catch(() => null);

  await test('danh mục: mỗi hàng có đơn vị, nguồn, nhóm; mã không trùng; mã cổ phiếu có thật', () => {
    const all = fs.readFileSync(path.join(ROOT, 'js', 'universe.js'), 'utf8');
    eq(new Set(C.ITEMS.map((x) => x.id)).size, C.ITEMS.length);
    C.ITEMS.forEach((it) => {
      ok(it.unit && it.spec && C.SOURCES[it.src] && C.GROUPS.some((g) => g.id === it.g), it.id);
      it.rel.forEach((r) => { ok(r.t, it.id); r.s.forEach((s) => ok(new RegExp('\\b' + s + '\\b').test(all), s + ' không có trong danh sách mã')); });
    });
  });
  await test('khung nhúng: chỉ Baltic Dry, không có số trong bảng, đúng mã nhúng của TradingView, giữ dòng ghi nguồn', () => {
    const fr = C.ITEMS.filter((x) => x.frame), html = C.frameDoc('INDEX:BDI', 'light'), page = fs.readFileSync(path.join(ROOT, 'js', 'commodity-page.js'), 'utf8');
    eq(fr.map((x) => x.id).join(), 'bdi'); ok(fr.every((x) => x.src === 'tv' && x.frame === 'INDEX:BDI'));
    ok(html.includes('tradingview-widget-copyright') && html.includes('by TradingView'));
    const cfg = JSON.parse(html.match(/embed-widget-symbol-overview\.js" async>([\s\S]*?)<\/script>/)[1]); eq(cfg.symbols[0][0], 'INDEX:BDI|12M'); eq(cfg.colorTheme, 'light');
    ok(/src="data:text\/html/.test(page), 'khung phải mở bằng địa chỉ data: để tách khỏi phiên đăng nhập');
  });
  await test('chuỗi FRED của khối trùng danh sách kho tự lấy', () => eq(C.FRED.slice().sort().join(), VST.macro.CMD_FRED.slice().sort().join()));
  await test('mọi cột World Bank trang dùng đều có trong máy chủ và ngược lại (trừ tôm: World Bank ngừng cập nhật từ 11/2023)', () => {
    if (!pk) return;
    eq(C.ITEMS.filter((x) => x.src === 'pink').map((x) => x.col).sort().join(), pk.PINK_COLS.map((x) => x.id).filter((x) => x !== 'shrimp').sort().join());
  });

  await test('thay đổi: tháng so đúng tháng, thiếu tháng thì để trống; ngày so phiên gần nhất trước mốc', () => {
    const m = (y, k) => Date.UTC(y, k - 1, 1);
    const s = [[m(2025, 11), 80], [m(2026, 8), 90], [m(2026, 10), 100], [m(2026, 11), 110]];
    near(C.change(s, 'M', 1), 10); near(C.change(s, 'M', 12), 37.5); near(C.change(s, 'M', 3), (110 / 90 - 1) * 100);
    eq(C.change(s, 'M', 2) === null, true, 'thiếu T9');
    const d = [[Date.UTC(2026, 10, 20), 50], [Date.UTC(2026, 11, 21), 60], [Date.UTC(2026, 11, 22), 66]];
    near(C.change(d, 'D', 1), 32); eq(C.change(d, 'D', 12), null); eq(C.change([], 'D', 1), null);
    eq(new Date(C.monthsBack(Date.UTC(2026, 2, 31), 1)).toISOString().slice(0, 10), '2026-02-28');
  });
  await test('dòng bảng: đánh dấu số cũ, 12 tháng gần nhất; nhóm mạnh nhất bỏ số cũ', () => {
    const it = C.BY_ID.urea, now = Date.UTC(2026, 11, 26);
    const s = Array.from({ length: 30 }, (x, i) => [Date.UTC(2024, 5 + i, 1), 100 + i]);
    const r = C.row(it, s, now); eq(r.v, 129); eq(r.spark.length, 13); eq(r.old, false);
    eq(C.row(it, s.slice(0, 20), now).old, true); eq(C.row(it, [], now).v, null);
    const mv = C.movers([{ v: 1, m1: 5 }, { v: 1, m1: -3 }, { v: 1, m1: 9, old: true }, { v: 1, m1: -8 }, { v: null }], 1);
    eq(mv.up[0].m1, 5); eq(mv.down[0].m1, -8);
  });
  await test('USDA: xếp lại theo tháng, bỏ ô trống', () => {
    const o = C.parseUsda(JSON.stringify([{ date: '2026-11-01T00:00:00.000', gulf_to_japan: '72.83', pnw_to_japan: '39.75' }, { date: '2026-10-01T00:00:00.000', gulf_to_japan: '76' }]));
    eq(o.gulf_to_japan.map((x) => x[1]).join(), '76,72.83'); eq(o.pnw_to_japan.length, 1); eq(C.parseUsda('<html>'), null); eq(C.parseUsda('[]'), null);
    if (st) { eq(st.points('usda', {}, JSON.stringify([{ date: '2026-11-01', gulf_to_japan: '72.83' }, {}])), 1); eq(st.points('usda', {}, '{"error":1}'), 0); }
  });

  if (pk) {
    // Bố cục như sheet "Monthly Prices" thật; số bịa.
    const names = ['Crude oil, Brent', 'Coal, Australian', 'Rice, Viet Namese 5%', 'Rubber, TSR20 **', 'Urea ', 'Iron ore, cfr spot', 'Copper'];
    const units = ['($/bbl)', '($/mt)', '($/mt)', '($/kg)', '($/mt)', '($/dmtu)', '($/kg)'];
    const sheet = (over) => [['World Bank Commodity Price Data (The Pink Sheet)'], ['monthly prices in nominal US dollars'], [null], ['Updated on December 02, 2026'],
      [null].concat(names), [null].concat(units), ['2012M12', 1, 1, 1, 1, 1, 1, 1], ['2026M10', 100, 152.3, 413.9, 2.55, 420, 90.8, 5], ['2026M11', 95, 146.4, '…', 2.42123456, 414.4, 90.6, 5]].concat(over || []);
    await test('World Bank: đọc đúng cột, bỏ cột sai đơn vị, ô … là trống', () => {
      const r = pk.parsePink(sheet(), 2014);
      eq(r.at, '2026-12-02'); eq(r.from, '2026-10'); eq(r.to, '2026-11');
      eq(JSON.stringify(r.s.coal), '[152.3,146.4]'); eq(JSON.stringify(r.s.ricevn), '[413.9,null]'); eq(r.s.rubber[1], 2.4212); eq(r.s.urea[0], 420); eq(r.s.iron[1], 90.6);
      ok(!r.s.copper && r.miss.includes('copper'), 'đồng ghi $/kg phải bị bỏ'); ok(r.miss.includes('dap'));
      const body = JSON.stringify(r), o = C.parsePink(body);
      eq(o.s.ricevn.length, 1); eq(o.s.coal[1][0], Date.UTC(2026, 10, 1)); eq(o.s.coal[1][1], 146.4);
      if (st) { eq(st.points('pink', {}, body), 9); ok(st.reject('pink', 3, 9, 1000)); eq(st.reject('pink', 9, 9, 1000), ''); }
    });
    await test('World Bank: thiếu tháng ở giữa hoặc sai bố cục → không nhận', () => {
      eq(pk.parsePink(sheet([['2027M02', 1, 1, 1, 1, 1, 1, 1]]), 2014), null); eq(pk.parsePink([['x']], 2014), null); eq(C.parsePink('{}'), null);
    });
    await test('địa chỉ file mới nhất lấy từ trang, chỉ nhận tên miền World Bank', () => {
      const u = 'https://thedocs.worldbank.org/en/doc/abc-0050012027/related/CMO-Historical-Data-Monthly.xlsx';
      eq(pk.pinkUrl('<a href="' + u + '">Monthly</a>'), u); eq(pk.pinkUrl('<a href="https://x.vn/CMO-Historical-Data-Monthly.xlsx">'), '');
    });
  }
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  process.exit(fail ? 1 : 0);
})();
