// Kiểm thử công cụ Đáy thị trường: hàm thuần VST.bottoms (js/bottoms.js), kho giá dài hạn VST.LongCloseSource (js/data.js, máy chủ giả) và giao diện
// js/lab-bottom.js trên DOM rút gọn. Chạy: node tests/bottoms.test.js
(async function () {
  const path = require('path'), fs = require('fs');
  const root = path.join(__dirname, '..');
  globalThis.window = globalThis;
  ['config', 'data', 'universe', 'bottoms'].forEach((f) => require(path.join(root, 'js/' + f + '.js')));
  const B = VST.bottoms;
  let pass = 0, fail = 0;
  async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n  ')); } }
  const eq = (a, b, m) => { a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) throw new Error((m ? m + ': ' : '') + 'mong đợi ' + b + ', nhận ' + a); };
  const ok = (c, m) => { if (!c) throw new Error(m || 'điều kiện sai'); };
  const near = (a, b, e, m) => { if (!(Math.abs(a - b) <= (e || 1e-9))) throw new Error((m || '') + ' mong đợi ' + b + ', nhận ' + a); };
  // Đường gấp khúc qua các mốc [phiên, giá].
  const path2 = (pts) => { const out = []; for (let k = 1; k < pts.length; k++) for (let i = pts[k - 1][0]; i < pts[k][0]; i++) out.push(pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * (i - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0])); out.push(pts[pts.length - 1][1]); return out; };

  await test('find: giảm và tăng đủ mức mới là đáy lớn', () => {
    const px = path2([[0, 100], [50, 150], [100, 110], [130, 121], [160, 100], [260, 200], [300, 170], [340, 210], [380, 150]]);
    const a = B.find(px, 0.2, 0.2);
    eq(a.map((e) => [e.peak, e.low, e.next, e.confirmed]), [[50, 160, 340, true], [340, 380, 380, false]]);
    near(a[0].fall, 100 / 150 - 1); near(a[0].rise, 1.1);
    // Mức 10%: nhịp hồi 110 → 121 đủ 10% nên tách thành hai đáy, nhịp 200 → 170 cũng tính.
    eq(B.find(px, 0.1, 0.1).map((e) => e.low), [100, 160, 300, 380]);
    eq(B.find(px, 0.5, 0.2), []);
    eq(B.find([], 0.2, 0.2), []);
  });
  await test('find: chưa tăng đủ thì vẫn là một đợt giảm, lấy đáy thấp nhất', () => {
    const e = B.find(path2([[0, 100], [20, 75], [40, 86], [60, 70], [70, 80]]), 0.2, 0.2);
    eq(e.map((x) => [x.low, x.confirmed]), [[60, false]]); near(e[0].rise, 80 / 70 - 1);
  });

  await test('groups: đủ 19 ngành, Dầu khí và Viễn thông có mã UPCoM, mã cần tải không trùng', () => {
    const g = B.groups(VST.universe), l = B.symbolsOf(VST.universe);
    eq(g.length, 19); eq(new Set(l).size, l.length); ok(l.length > 600 && l.length < 900, 'số mã ' + l.length);
    ok(g.find((x) => x.id === 'oil-gas').symbols.indexOf('OIL') >= 0); ok(g.find((x) => x.id === 'banks').symbols.every((s) => VST.universe.info[s].exchange !== 'upcom'));
    const d = B.groups(VST.universe, true);
    ok(d.length > 19 && d.some((x) => x.name === 'Kim loại')); eq(new Set(d.map((x) => x.id)).size, d.length); ok(d.every((x) => x.symbols.every((s) => l.indexOf(s) >= 0)));
  });

  const days = Array.from({ length: 400 }, (x, i) => 18000 + i);
  const rec = (px, vol) => ({ d: days.slice(), c: px, v: px.map((x, i) => (vol ? vol(i) : 1)) });
  await test('member, groupIndex: bỏ mã ít khớp lệnh, bỏ phiên nhảy giá, giật lên xuống không làm chỉ số tăng dần', () => {
    const n = 400, flat = Array(n).fill(10);
    const bounce = flat.map((x, i) => (i % 2 ? 10 : 10.9));
    const split = flat.map((x, i) => (i < 200 ? 20 : 10));
    const quiet = B.member(B.align(days, rec(bounce, (i) => (i % 3 === 0 ? 1 : 0))));
    ok(quiet.every((x) => x !== x), 'mã ít khớp lệnh phải bị bỏ');
    const g = B.groupIndex([bounce, split, flat].map((p) => B.member(B.align(days, rec(p)))), n);
    near(g.px[n - 1], 100, 4, 'chỉ số'); eq(g.count[100], 3); eq(g.count[200], 2, 'phiên chia tách'); eq(g.count[5], 0);
  });

  // VN-Index: đỉnh 100, đáy 200, nhóm k tạo đáy sớm / muộn theo lệch cho trước.
  const ix = path2([[0, 100], [100, 150], [200, 100], [399, 180]]);
  const shape = (low, depth) => path2([[0, 100], [100, 150], [low, 150 * (1 - (depth || 0.4))], [399, 190]]);
  const gr = [['A', 180], ['B', 180], ['C', 199], ['D', 200], ['E', 210], ['F', 230], ['G', 200, 0.03]].map((x) => ({ id: x[0], name: 'Nhóm ' + x[0], px: shape(x[1], x[2]), count: Array(400).fill(5) }));
  gr.push({ id: 'H', name: 'Nhóm H', px: path2([[0, 100], [100, 150], [399, 60]]), count: Array(400).fill(4) }, { id: 'I', name: 'Nhóm I', px: shape(200), count: Array(400).fill(2) });
  await test('episode: thứ tự, cùng ngày cùng hạng, không giảm theo, chưa thấy đáy, thiếu mã', () => {
    const ep = B.find(ix, 0.2, 0.2)[0];
    eq([ep.peak, ep.low], [100, 200]);
    const e = B.episode(gr, ep, 400);
    eq(e.rows.map((r) => [r.id, r.rank, r.lead, r.status]), [['A', 1, 20, 'ok'], ['B', 1, 20, 'ok'], ['C', 3, 1, 'ok'], ['D', 4, 0, 'ok'], ['E', 5, -10, 'ok'], ['F', 6, -30, 'ok'], ['H', 7, -60, 'late']]);
    eq(e.none.map((r) => r.id), ['G']); eq(e.missing, ['I']); ok(e.enough && e.full);
    near(e.rows[0].fall, -0.4, 1e-9); ok(e.rows[0].already > 0); eq(e.rows[4].already, null);
  });
  await test('symbolsAt: chỉ mã có từ đỉnh và đủ thanh khoản', () => {
    const ep = B.find(ix, 0.2, 0.2)[0], s = (symbol, px, v) => ({ symbol, c: px, v: Array(400).fill(v) });
    eq(B.symbolsAt([s('AAA', shape(210), 1), s('BBB', shape(190), 1), s('CCC', shape(150), 0), s('DDD', shape(150).map((x, i) => (i < 120 ? 0 : x)), 1)], ep, 400).map((x) => x.symbol), ['BBB', 'AAA']);
  });
  await test('episode: cùng ngày thì nhóm có nhiều mã tạo đáy sớm đứng trước', () => {
    const ep = B.find(ix, 0.2, 0.2)[0], s = (low) => ({ symbol: 'M' + low, c: shape(low), v: Array(400).fill(1) });
    const g = (id, lows) => ({ id, name: id, px: shape(200), count: Array(400).fill(5), syms: lows.map(s) });
    const e = B.episode([g('A', [200, 199, 180]), g('B', [150, 160, 201]), g('C', [200, 200, 180]), g('D', [205, 206])], ep, 400);
    eq(e.rows.map((r) => [r.id, r.rank, Math.round(r.ahead * 100)]), [['B', 1, 67], ['A', 2, 33], ['C', 2, 33], ['D', 4, 0]]);
  });
  await test('summary: nhóm luôn đi đầu được đánh dấu, thứ tự lặp lại cho agree cao, xáo bài thì gần 0', () => {
    const ids = 'ABCDEFGHIJKL'.split(''), mk = (leads) => ({ enough: true, rows: ids.map((id, i) => ({ id, name: id, lead: leads[i], g60: 0.1, status: 'ok' })).sort((a, b) => b.lead - a.lead).map((r, i) => Object.assign(r, { rank: i + 1 })) });
    const fixed = B.summary(Array.from({ length: 6 }, () => mk(ids.map((x, i) => 30 - i * 5))));
    near(fixed.agree, 1, 1e-9); eq(fixed.rows[0].id, 'A'); ok(fixed.rows[0].lead1); eq(fixed.rows.filter((r) => r.lead1).length, 4); eq([fixed.rows[0].early, fixed.rows[0].first], [6, 6]);
    let seed = 5; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let ag = 0, stars = 0;
    for (let k = 0; k < 60; k++) { const s = B.summary(Array.from({ length: 8 }, () => mk(ids.map(() => Math.round(rnd() * 80 - 30) + rnd() / 1e3)))); ag += s.agree / 60; stars += s.rows.filter((r) => r.lead1).length / 60; }
    ok(Math.abs(ag) < 0.05, 'agree ngẫu nhiên ' + ag); ok(stars < 1, 'nhóm đạt sao do may rủi ' + stars);
    near(B.tail(3, 3, 1 / 3), 1 / 27, 1e-12); near(B.tail(0, 5, 0.3), 1, 1e-12); eq(B.median([3, 1, 2, 10]), 2.5);
  });

  // ---------- Kho giá dài hạn ----------
  const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
  function server(price) {
    const s = { calls: [], fail: () => false };
    s.fetchJson = async (url) => {
      s.calls.push(url);
      if (s.fail(url)) throw Object.assign(new Error('x'), { kind: 'http' });
      const codes = /code:([^~]+)/.exec(url)[1].split(','), from = Date.parse(/gte:([\d-]+)/.exec(url)[1]) / 86400000, data = [];
      codes.forEach((c) => { if (c === 'ZZZ') return; for (let d = Math.max(from, 20000); d <= s.last; d++) data.push({ code: c, date: iso(d), adClose: price(c, d, s), nmVolume: d % 7 ? 100 : 0 }); });
      return { data };
    };
    return s;
  }
  const mem = () => { const m = {}; return { m, getMany: async (k) => { const o = {}; k.forEach((x) => { if (m[x]) o[x] = m[x]; }); return o; }, setMany: async (o) => { Object.assign(m, o); } }; };
  await test('LongCloseSource: tải đủ, lần sau chỉ xin phiên mới, nối đúng khi giá điều chỉnh đổi', async () => {
    const srv = server((c, d, s) => (c === 'AAA' && s.adj ? 0.5 : 1) * (10 + d - 20000)), kv = mem();
    const mk = () => new VST.LongCloseSource({ fetchJson: srv.fetchJson, kv, hist: { bulkUrls: ['http://a'] } });
    srv.last = 20100;
    const seen = [], a = await mk().load(['AAA', 'BBB', 'CCC', 'DDD', 'ZZZ'], { last: iso(20099), now: 20100 * 86400000, onProgress: (d, n) => seen.push(d + '/' + n) });
    eq(srv.calls.length, 2); eq(a.missing, ['ZZZ']); eq(seen[seen.length - 1], '5/5'); eq(a.syms.AAA.d.length, 100, 'phiên chưa chốt phải bỏ'); eq([a.syms.AAA.v[5], a.syms.AAA.v[6]], [1, 0]);
    srv.calls.length = 0;
    await mk().load(['AAA', 'BBB', 'CCC', 'DDD', 'ZZZ'], { last: iso(20099), now: 20100 * 86400000 });
    eq(srv.calls.length, 0, 'đã đủ thì không gọi mạng');
    srv.last = 20105; srv.adj = true;
    const b = await mk().load(['AAA', 'BBB', 'CCC', 'DDD', 'ZZZ'], { last: iso(20105), now: 20106 * 86400000 });
    eq(srv.calls.length, 1); ok(/gte:/.test(srv.calls[0]) && srv.calls[0].indexOf(iso(20079)) > 0, srv.calls[0]);
    eq(b.syms.AAA.d.length, 106); near(b.syms.AAA.c[0], 5, 1e-4); near(b.syms.AAA.c[105], 57.5, 1e-4); near(b.syms.BBB.c[0], 10, 1e-4);
    for (let i = 1; i < 106; i++) eq(b.syms.AAA.d[i] - b.syms.AAA.d[i - 1], 1);
  });
  await test('LongCloseSource: lô lỗi thì hỏi từng mã, mất mạng hẳn thì báo lỗi, đã lưu một phần thì tải tiếp', async () => {
    const srv = server((c, d) => 10 + d - 20000), kv = mem(); srv.last = 20050; srv.fail = (u) => /AAA/.test(u);
    const one = async (s) => (s === 'CCC' ? Promise.reject(new VST.DataError('không có')) : Array.from({ length: 51 }, (x, i) => ({ time: (20000 + i) * 86400, close: 10 + i, volume: 1 })));
    const mk = (h) => new VST.LongCloseSource({ fetchJson: srv.fetchJson, kv, hist: { bulkUrls: ['http://a', 'http://b'], getHistoryRange: h } });
    const a = await mk(one).load(['AAA', 'BBB', 'CCC', 'DDD', 'EEE'], { last: iso(20050), now: 20051 * 86400000 });
    eq(Object.keys(a.syms).sort(), ['AAA', 'BBB', 'DDD', 'EEE']); eq(a.missing, ['CCC']); eq(a.syms.AAA.d.length, 51);
    const kv2 = mem(), dead = new VST.LongCloseSource({ fetchJson: () => Promise.reject(Object.assign(new Error('x'), { kind: 'network' })), kv: kv2, hist: { bulkUrls: ['http://a'], getHistoryRange: () => Promise.reject(new VST.DataError('mất mạng', 'AAA', 'network')) } });
    let err = null; try { await dead.load(['AAA', 'BBB'], { last: iso(20050) }); } catch (e) { err = e; }
    ok(err && err.name === 'DataError'); eq(Object.keys(kv2.m).length, 0, 'lỗi mạng không được ghi là không có mã');
    srv.calls.length = 0; await mk(one).load(['AAA', 'BBB', 'DDD', 'EEE', 'FFF'], { last: iso(20050), now: 20051 * 86400000 });
    eq(srv.calls.length, 1); ok(/code:FFF~/.test(srv.calls[0]));
  });

  await test('backfill: ước tính phần VN-Index nguồn không có, theo vốn hóa, không dùng khi thiếu dữ liệu', () => {
    const N = 1200, d0 = 15000, cut = 500, all = Array.from({ length: N }, (x, i) => d0 + i), wv = path2([[0, 100], [200, 160], [420, 110], [800, 220], [1199, 180]]).map((x, i) => x * (1 + 0.01 * Math.sin(i * 1.7)));
    // 80 mã đi theo thị trường, thêm nhiễu riêng nhỏ; mã 0 rất lớn.
    const list = Array.from({ length: 80 }, (x, s) => ({ shares: s ? 10 : 500, rec: { d: all.slice(), c: all.map((d, i) => wv[i] / 10 * (1 + 0.004 * Math.sin(i * (s + 1)))), v: all.map(() => 1) } }));
    list[3].rec.d.push(d0 + N + 3); list[3].rec.c.push(1); list[3].rec.v.push(1);
    list.push({ shares: 10, rec: { d: [d0 - 5], c: [1], v: [1] } }); // ngày lẻ ghi nhầm
    const days = all.slice(cut), px = wv.slice(cut), b = B.backfill(days, px, list);
    eq(b.days.length, cut); eq(b.days[0], d0); ok(b.corr > 0.9, 'khớp ' + b.corr); eq(b.px.length, cut);
    ok(Math.abs(b.px[0] / wv[0] - 1) < 0.03, 'điểm đầu ' + b.px[0]);
    const full = b.px.concat(px), e = B.find(full, 0.2, 0.2)[0]; ok(Math.abs(e.low - 420) <= 4, 'đáy ở ' + e.low);
    eq(B.backfill(days, px, list.slice(0, 10)), null); eq(B.backfill(all, wv, list), null);
  });

  // ---------- Hiệu suất sau đáy ----------
  const flat = (f, n) => ({ c: Array.from({ length: n }, (x, i) => f(i)), v: Array.from({ length: n }, () => 1) });
  await test('growth: giữ giá khi không khớp, bỏ phần nhảy do chia tách, bỏ mã kém thanh khoản', () => {
    const a = flat((i) => (i < 30 ? 10 : 10 + (i - 30) * 0.1), 60), g = B.growth(a, 30, 20);
    near(g[0], 1, 1e-9); near(g[20], 1.2, 1e-9);
    a.c[35] = 0; a.v[35] = 0; near(B.growth(a, 30, 20)[5], 1.04, 1e-9); near(B.growth(a, 30, 20)[6], 1.06, 1e-9);
    const b = flat((i) => (i < 40 ? 10 : 5), 60); near(B.growth(b, 30, 20)[20], 1, 1e-9);
    const c = flat(() => 10, 60); for (let i = 11; i < 20; i++) c.v[i] = 0; eq(B.growth(c, 30, 20), null);
    const d = flat((i) => (i > 30 && i < 36 ? 0 : i <= 30 ? 10 : 16), 60); near(B.growth(d, 30, 20)[6], 1.6, 1e-9, 'nghỉ giao dịch 5 phiên rồi tăng 60% là thật');
  });
  await test('after, ranking, afterSummary: chung mốc ngày VN-Index tạo đáy, đáy chưa đủ phiên không tính', () => {
    const n = 200, px = Array.from({ length: n }, () => 100);
    [50, 120, 185].forEach((l) => { for (let k = 1; k <= 14 || (l < 180 && k <= 60 && l + k < n); k++) px[l + k] = 100 + k * 0.5; });
    const lows = [50, 120, 185].map((low) => ({ peak: low - 20, low, confirmed: true }));
    // Nhóm k tăng k/10 % mỗi phiên sau từng đáy (3 mã, một mã đi gấp đôi).
    const gr = Array.from({ length: 9 }, (x, k) => ({ id: 'g' + k, name: 'Nhóm ' + k, syms: [1, 1, 2].map((m) => flat((i) => { const l = [185, 120, 50].find((z) => i >= z); return 10 * (1 + (l ? Math.min(60, i - l) * m * k / 1000 : 0)); }, n)) }));
    gr.push({ id: 'it', name: 'Ít mã', syms: gr[0].syms.slice(0, 2) });
    const list = lows.map((e) => B.after(gr, px, e, n)), a = list[0];
    eq(a.len, 149); eq(list[2].len, 14); eq(a.rows.length, 9, 'nhóm dưới 3 mã bị bỏ'); near(a.ref[20], 0.1, 1e-9);
    near(a.rows[8].path[20], 20 * 0.008 * 4 / 3, 1e-9); near(a.rows[8].at[20].mid, 0.16, 1e-9); near(a.rows[4].at[20].beat, 1 / 3, 1e-9);
    const r = B.ranking(a, 20); eq(r.rows.map((x) => x.id).slice(0, 2), ['g8', 'g7']); near(r.rows[0].ex, r.rows[0].v - 0.1, 1e-9);
    eq(B.ranking(a, 250), null); eq(B.ranking(list[2], 20), null);
    const s = B.afterSummary(list, 20); eq(s.episodes.length, 2); eq(s.short.length, 1); eq(s.rows[0].id, 'g8'); eq([s.rows[0].first, s.rows[0].beat, s.rows[0].n], [2, 2, 2]); near(s.agree, 1, 1e-9); ok(!s.rows[0].lead1, 'dưới 5 đáy không gắn sao');
    eq(B.afterSummary(list, 10).episodes.length, 3); eq(B.STEPS, [5, 10, 20, 60, 120, 250]);
  });

  // ---------- Giao diện ----------
  await test('trang: tải, xếp thứ tự, đổi mức %, mở một nhóm, gộp nhiều đáy, nhóm nhỏ hơn', async () => {
    const dom = require('./mini-dom')('<html><body><section id="p"></section></body></html>');
    globalThis.document = dom.document;
    globalThis.localStorage = { getItem: () => null, setItem() {} };
    ['market-clock', 'assets', 'lab-chart', 'lab-core', 'season', 'lab-bottom'].forEach((f) => require(path.join(root, 'js/' + f + '.js')));
    const N = 2600, d0 = 18000, wave = path2([[0, 100], [300, 200], [500, 130], [900, 260], [1000, 190], [1400, 300], [1500, 200], [1900, 380], [2050, 250], [2400, 420], [2500, 320], [2599, 350]]);
    const bars = wave.map((c, i) => ({ time: (d0 + i) * 86400, close: c, volume: 1 }));
    const h = (s) => { let x = 0; for (const c of s) x = x * 31 + c.charCodeAt(0) | 0; return Math.abs(x) % 25 - 12; };
    VST.LongCloseSource.prototype.load = async (list, o) => { ok(/^\d{4}-/.test(o.last)); o.onProgress(1, 2); const syms = {}; list.forEach((s) => { const x = VST.universe.info[s], k = x.exchange === 'hose' && !(h(s) % 3) ? 0 : h(x.industry), pre = k ? 0 : 200; syms[s] = { d: Array.from({ length: pre }, (z, i) => d0 - pre + i).concat(bars.map((b) => b.time / 86400)), c: Array.from({ length: pre }, () => wave[0] / 10).concat(wave.map((z, i) => wave[Math.max(0, Math.min(N - 1, i + k))] / 10)), v: Array.from({ length: pre + N }, () => 1) }; }); return { syms, missing: ['HPG'] }; };
    // Mã HOSE có thêm 200 phiên trước VN-Index: phải ước tính chỉ số cho phần đó và ghi rõ. Chỉ mã đi đúng nhịp chỉ số mới có số cổ phiếu.
    VST.FundamentalSource.prototype.getAllRatios = async () => { const o = {}; VST.universe.all.forEach((s) => { if (!(h(s) % 3)) o[s] = { shares: 1e8 }; }); return o; };
    VST.ForeignSource.vnToday = () => ({ date: iso(d0 + N + 5), closed: true });
    const saved = {}, pane = dom.document.getElementById('p'), opened = {};
    const env = { mk: 'vn', store: { get: (k, d) => (k in saved ? saved[k] : d), set: (k, v) => { saved[k] = v; } }, data: { load: async () => bars }, status() {}, errorText: (e) => e.message, seg: (box, items, v, fn) => { opened.detail = fn; } };
    VST.labTools.find((t) => t.id === 'bottom').mount(pane, env);
    await new Promise((r) => setTimeout(r, 60));
    const text = () => pane.textContent.replace(/\s+/g, ' ');
    if (/lỗi|undefined|NaN/i.test(text())) throw new Error(text().slice(0, 900));
    ok(/Các đáy dò được: 5/.test(text()), text().slice(0, 600)); ok(/chưa xác nhận/.test(text())); ok(text().indexOf(VST.season.fmtDay(d0 - 200) + ' đến') > 0, 'nối phần ước tính'); ok(/do web ước tính/.test(text())); ok(/Gộp 4 đáy/.test(text())); ok(/quá ít để kết luận/.test(text()));
    // Mặc định: hiệu suất T+20. Bấm mốc khác, bấm sang thứ tự tạo đáy.
    ok(/20 phiên sau đáy/.test(text())); ok(/nhóm nào hồi mạnh ở T\+20/.test(text())); ok(/T\+250/.test(text()));
    const press = (sel) => { const b = pane.querySelector(sel); ok(b, sel); b.dispatch('click'); if (/undefined|NaN/.test(text())) throw new Error(text().slice(0, 900)); };
    press('[data-n="60"]'); ok(/60 phiên sau đáy/.test(text())); ok(/hồi mạnh ở T\+60/.test(text())); eq(saved['bottom.n'], 60);
    press('.btm-row[data-g]'); ok(/Mã nào tăng mạnh nhất sau 60 phiên/.test(text()));
    press('[data-n="250"]'); ok(/hồi mạnh ở T\+250|Mới có \d đáy đủ số liệu/.test(text()));
    press('[data-view="order"]'); ok(/tạo đáy (đầu tiên, )?ngày/.test(text())); ok(/mã đáy sớm/.test(text())); ok(/nhóm nào hay đi trước/.test(text())); eq(saved['bottom.view'], 'order');
    const rows = pane.querySelectorAll('.btm-row').length; ok(rows > 15, 'số hàng ' + rows);
    opened.detail('1'); ok(pane.querySelectorAll('.btm-row').length > rows); ok(/Kim loại/.test(text()));
    ok(!/undefined|NaN/.test(text()));
    fs.existsSync(path.join(root, 'lab.html')) && ok(/js\/bottoms\.js[\s\S]*js\/lab-bottom\.js/.test(fs.readFileSync(path.join(root, 'lab.html'), 'utf8')));
  });

  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  if (fail) process.exit(1);
})();
