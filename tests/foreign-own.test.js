// Kiểm thử tỷ lệ sở hữu nước ngoài từng mã (js/foreign-own.js, ForeignSource.getLong / getOwnership): node tests/foreign-own.test.js
// Các tình huống lấy theo số thật của nguồn VNDirect đo ngày 30/12/2026.
const path = require('path'), assert = require('assert'), eq = assert.deepStrictEqual, ok = assert.ok;
globalThis.window = globalThis;
['config', 'exchanges', 'foreign-own', 'data'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const O = VST.foreignOwn;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const day = (i) => new Date(Date.parse('2024-01-01') + i * 86400000).toISOString().slice(0, 10);
const recs = (l) => l.map((x, i) => ({ date: day(i), totalRoom: x[0], currentRoom: x[1] })), rep = (n, x) => Array.from({ length: n }, () => x);
const H = (l) => O.held(recs(l)).map((x) => x.held);

(async function () {
  await test('nắm giữ = tối đa − còn lại; cả hai bằng 0 là không có số, không phải 0', () => eq(H([[490, 200], [490, 210], [0, 0], [null, null]]), [290, 280, null, null]));
  await test('nguồn quên totalRoom một ngày: dùng số liền trước; currentRoom âm khi room 0: nắm giữ thật', () => { eq(H([[490, 200], [0, 205], [490, 206]]), [290, 285, 284]); eq(H([[0, 0], [0, -21], [0, 0]]), [null, 21, null]); });
  await test('currentRoom = 0: tin khi đang gần hết room, bỏ khi là lỗi ghi', () => {
    eq(H([[300, 1], [300, 0], [300, 0], [300, 2]]), [299, 300, 300, 298]);
    eq(H([[490, 262], [490, 0], [490, 260]]), [228, null, 230]);
    eq(H([[490, 489], [490, 0], [490, 0]]), [1, null, null]); eq(H([[490, 0], [490, 0]]), [null, null]); eq(H([[490, 0], [490, 3]]), [490, 487]);
  });
  await test('room nhảy mà số còn lại đứng yên: bỏ tới khi hai số khớp; đổi mức trần và chia thưởng thì giữ', () => {
    eq(H([[99, 75], [99, 75], [4000, 75], [520, 99], [520, 98], [520, 497], [520, 495]]), [24, 24, null, null, null, 23, 25]);
    eq(H([[575, 190], [575, 190], [1175, 789], [1175, 788]]), [385, 385, 386, 387]);
    eq(H([[300, 10], [300, 9], [360, 11], [360, 12]]), [290, 291, 349, 348]);
  });
  await test('còn lại lớn hơn tối đa: bỏ; nhảy rồi về chỗ cũ trong 1–2 phiên: bỏ', () => {
    eq(H([[108, 71], [108, 131], [213, 131]]), [37, null, 82]);
    eq(H([[1235, 734], [1257, 695], [1235, 735], [1235, 736]]), [501, null, 500, 499]);
  });
  await test('đứng yên trong lúc khối ngoại vẫn mua bán: bỏ cả quãng; hết room hoặc không ai mua bán thì giữ', () => {
    const f = (l, net) => O.held(recs(l).map((r, i) => Object.assign(r, { netVol: net[i] || 0 }))).map((x) => x.held), five = [0, 3, -2, 4, 5, 6, 0, 0];
    eq(f(rep(8, [490, 80]).concat([[490, 480]]), five), rep(8, null).concat(10)); eq(f(rep(8, [490, 80]), [0, 3]), rep(8, 410)); eq(f(rep(8, [490, 0]).concat([[490, 1]]), five).slice(0, 2), [490, 490]);
  });
  await test('lệch hẳn một khối rồi về lại mà không có mua bán: bỏ quãng giữa; có mua bán thật thì giữ', () => {
    const l = [490, 480, 481, 100, 99, 98, 97, 478, 477], f = (net) => O.held(recs(l.map((c) => [490, c])).map((r, i) => Object.assign(r, { netVol: net[i] || 1 }))).map((x) => x.held);
    eq(f([]), [0, 10, 9, null, null, null, null, 12, 13]); eq(f([0, 0, 0, 381])[3], 390);
    const one = (l, net) => O.held(recs(l.map((c) => [490, c])).map((r) => Object.assign(r, { netVol: net }))).map((x) => x.held); eq(one([190, 189, 480, 481], 1), [null, null, 10, 9]); eq(one([480, 481, 190, 189], 1), [10, 9, 300, 301]);
  });
  await test('vốn hóa trừ cổ phiếu quỹ: room ra 51,8% thì lấy 49%', () => { const l = recs(rep(3, [518, 40])), b = O.build(l, { [day(0)]: 1000 }); eq(+b[0].limit.toFixed(2), 49); ok(Math.abs(b[0].own - 478 / 518 * 49) < 1e-9); });
  await test('số cổ phiếu theo từng đoạn: ngày không hưởng quyền đến trước ngày room đổi thì % không tụt', () => {
    const l = recs(rep(20, [490, 200]).concat(rep(20, [588, 240]))), sh = {}; l.forEach((x, i) => { sh[x.date] = i < 14 ? 1000 : 1200; });
    const b = O.build(l, sh); eq(b.length, 40); b.forEach((x) => { ok(Math.abs(x.own - 29) < 0.01, x.date + ' ' + x.own); ok(Math.abs(x.limit - 49) < 0.01); });
    const s = O.samples(l); ok(s.length <= 14 && s.includes(day(0)) && s.includes(day(20)));
    eq(O.build(l, {}), []); eq(O.build(recs([[0, -20]]), { [day(0)]: 1000 }), [{ date: day(0), own: 2, limit: null }]);
  });
  await test('đoạn ngắn nằm trọn sau ngày không hưởng quyền: suy số cổ phiếu từ đoạn sau; nới room thì không suy', () => {
    const l = recs(rep(4, [300, 10]).concat(rep(4, [390, 13]))), sh = {}; l.forEach((x) => { sh[x.date] = 1300; });
    eq(O.build(l, sh).map((x) => +x.own.toFixed(2)), rep(8, 29)); const m = recs(rep(4, [300, 10]).concat(rep(4, [490, 200])));
    m.forEach((x) => { sh[x.date] = 1000; }); eq(O.build(m, sh).map((x) => [+x.own.toFixed(6), x.limit]), rep(4, [29, 30]).concat(rep(4, [29, 49])));
  });
  await test('trần quay lại mức cũ và đường liền ở hai đầu: vốn hóa của nguồn cộng sớm, lấy theo trần cũ; đổi trần thật thì giữ', () => {
    const f = (mid, sh) => { const l = recs(rep(4, [1000, 670]).concat(rep(4, mid), rep(4, [1250, 860]))), m = {}; l.forEach((x, i) => { m[x.date] = i < 4 ? 1000 : i < 8 ? sh : 1250; }); return O.build(l, m).map((x) => +x.own.toFixed(1)); };
    eq(f([1200, 806], 1400), rep(4, 33).concat(rep(4, 32.8), rep(4, 31.2))); // SSI 2–7/2026
    eq(f([550, 180], 1120), rep(4, 33).concat(rep(4, 33), rep(4, 31.2))); // MSN 2021: trần 100% hạ xuống 49% một thời gian
  });
  await test('nhảy lên rồi rơi về sau một đợt chia tách: so theo phần room đã dùng, bỏ quãng giữa (SHB 8–10/2021)', () => {
    const l = recs(rep(6, [527, 501]).concat(rep(6, [578, 116]), rep(6, [800, 712]))); eq(O.held(l.map((r, i) => Object.assign(r, { currentRoom: r.currentRoom - i % 2, netVol: 1 }))).map((x) => x.held == null), rep(6, false).concat(rep(6, true), rep(6, false)));
  });
  await test('at: số cuối cùng trong khoảng ngày, không có thì null', () => { const l = [{ date: '2024-01-02', own: 1 }, { date: '2024-01-05', own: 2 }]; eq([O.at(l, '2024-01-01', '2024-01-04').own, O.at(l, '2024-01-03', '2024-01-04'), O.at(l, '2024-01-03', '2024-02-01').own, O.at([], 'a', 'b')], [1, null, 2, null]); });
  await test('ForeignSource: một lệnh lịch sử, hai lệnh vốn hóa và giá theo danh sách ngày; phiên hôm nay chưa xong thì bỏ', async () => {
    const urls = [], src = new VST.ForeignSource({ vndUrl: 'https://api-finfo.vndirect.com.vn/v4/foreigns' });
    const rec = (d, b, t, c) => ({ code: 'HPG', type: 'STOCK', tradingDate: d, buyVol: b, sellVol: 0, buyVal: b * 10, sellVal: 0, totalRoom: t, currentRoom: c });
    src._get = async (u) => { urls.push(u); const d = (/(?:reportDate|date):([\d,-]+)/.exec(u) || [])[1];
      if (u.includes('/foreigns')) return { data: [rec('2026-12-30', 5, 490, 1), rec('2026-12-29', 0, 490, 200), rec('2026-12-28', 7, 490, 201)] };
      return { data: d.split(',').map((x) => (u.includes('/ratios') ? { reportDate: x, value: 25e6 } : { date: x, close: 25 })) }; };
    const l = await src.getLong('hpg', Date.parse('2026-12-30T05:00:00Z')); eq([l.days, l.rows.length, l.rows[0].net], [['2026-12-28', '2026-12-29'], 1, 70]);
    const o = await src.getOwnership('HPG', l.recs); eq(o.map((x) => [x.date, +x.own.toFixed(2), +x.limit.toFixed(2)]), [['2026-12-28', 28.9, 49], ['2026-12-29', 29, 49]]); eq(urls.length, 3);
  });
  console.log(pass + ' đạt, ' + fail + ' hỏng'); process.exit(fail ? 1 : 0);
})();
