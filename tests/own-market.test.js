// Kiểm thử tỷ lệ nước ngoài nắm của cả sàn (supabase/functions/vst-own): node tests/own-market.test.js
const fs = require('fs'), cp = require('child_process'), path = require('path'), assert = require('assert'), ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
require('../js/foreign-own.js'); require('../supabase/functions/vst-own/own.js');
const M = VST.ownMarket, O = VST.foreignOwn, eq = (a, b, m) => assert.deepStrictEqual(a, b, m), ok = (v, m) => assert.ok(v, m), near = (a, b, e, m) => ok(Math.abs(a - b) <= e, (m || '') + ' ' + a + ' ~ ' + b);
let pass = 0, fail = 0;
const jobs = [], test = (n, f) => jobs.push([n, f]);
const DATES = []; for (let t = Date.parse('2026-06-01'); t <= Date.parse('2026-12-29'); t += 86400000) if (new Date(t).getUTCDay() % 6) DATES.push(new Date(t).toISOString().slice(0, 10));
const Z = DATES[DATES.length - 1], CUT = '2026-09-01', MOVE = '2026-12-28';
// Sàn giả: A đủ số; B hết room được ghi từ 1/9 thì nguồn ghi 0 và cổ phiếu nhân đôi ngày 1/10; C chưa bao giờ có số; D ở HNX rồi sang HOSE; E ở UPCoM.
const shares = (s, d) => ({ A: 1e9, B: d < '2026-10-01' ? 1e8 : 2e8, C: 5e8, D: 2e8, E: 9e8 }[s]);
const room = (s, d, i) => (s === 'A' ? [49e7, 29e7 - i * 1e5] : s === 'B' ? (d < CUT ? [49e6, 9e6 - i * 1e3] : [0, 0]) : s === 'C' ? [0, 0] : s === 'D' ? [98e6, 78e6 - i * 1e3] : [441e6, 1e6]);
const floor = (s, d) => (s === 'E' ? 'UPCOM' : s === 'D' && d < MOVE ? 'HNX' : 'HOSE');
const line = (s, d) => { const i = DATES.indexOf(d), r = room(s, d, i); return { code: s, floor: floor(s, d), type: 'STOCK', tradingDate: d, buyVol: 10, sellVol: 5, totalRoom: r[0], currentRoom: r[1] }; };
let thin = false;
globalThis.fetch = async (u) => {
  const q = decodeURIComponent(u), code = (q.match(/code:([A-Z]+)/) || [])[1], ds = ((q.match(/(?:reportDate|[~:]date|tradingDate):([\d,-]{10,})/) || [])[1] || '').split(','), k = q.match(/v4\/(\w+)/)[1];
  const all = code ? [code] : ['A', 'B', 'C', 'D', 'E']; let data = [];
  if (k === 'foreigns') data = code ? DATES.map((d) => line(code, d)) : thin ? [] : all.filter((s) => floor(s, ds[0]) !== 'UPCOM').map((s) => line(s, ds[0])).concat(Array.from({ length: 300 }, (x, i) => ({ code: 'X' + i, floor: 'HOSE', totalRoom: 49, currentRoom: 49 - i % 2 })));
  if (k === 'ratios') all.forEach((s) => ds.forEach((d) => data.push({ code: s, reportDate: d, value: shares(s, d) * 20000 }))); if (k === 'stock_prices') all.forEach((s) => ds.forEach((d) => data.push({ code: s, date: d, close: 20 })));
  if (!code && k !== 'foreigns') for (let i = 0; i < 300; i++) data.push(k === 'ratios' ? { code: 'X' + i, value: 100 * 20000 } : { code: 'X' + i, close: 20 });
  return { ok: true, json: async () => ({ data }) };
};
const at = (r, ex, d) => r.r[ex].find((x) => x[0] === d);

test('cộng cả lịch sử: đúng sàn theo ngày, mã ngừng ghi giữ tỷ lệ cũ theo số cổ phiếu mới, mã chưa có số thì để ngoài', async () => {
  const h = await M.history(['A', 'B', 'C', 'D', 'E'], Z); eq([h.bad, h.none], [[], ['C']]);
  const d0 = '2026-06-01', a = at(h, 'HOSE', d0); eq(a[3], 2); near(a[1], 20e7 + 40e6, 1); near(a[2], 1.1e9, 1e3); near(at(h, 'HNX', d0)[1], 2e7, 1);
  const i = DATES.indexOf(CUT) - 1, own = (40e6 + i * 1e3) / 1e8, x = at(h, 'HOSE', '2026-11-02'), j = DATES.indexOf('2026-11-02'); near(x[2], 1.2e9, 1e3, 'cổ phiếu B nhân đôi'); near(x[1], 20e7 + j * 1e5 + own * 2e8, 2e3);
  eq([at(h, 'HOSE', MOVE)[3], at(h, 'HNX', MOVE)], [3, undefined], 'D sang HOSE'); eq(Object.keys(h.s).sort(), ['A', 'B', 'D', 'E']); eq(h.s.B[0], 49e6, 'room cuối cùng biết được');
});
test('thêm từng phiên cho ra đúng số như tính cả lịch sử', async () => {
  const to = '2026-08-31', list = ['A', 'B', 'D'], full = await M.history(list, Z); let h = await M.history(list, to), s = h.s;
  for (const d of DATES.filter((x) => x > to)) {
    const sh = {}; list.forEach((k) => { sh[k] = shares(k, d); }); const r = M.step(s, list.map((k) => line(k, d)), sh); s = r.s;
    ['HOSE', 'HNX'].forEach((e) => { const w = at(full, e, d); if (!w) { eq(r.r[e][2], 0, d); return; } eq(r.r[e][2], w[3], d); near(r.r[e][0], w[1], w[1] * 1e-4, d + ' ' + e); near(r.r[e][1], w[2], w[2] * 1e-4, d + ' ' + e); });
  }
});
test('một phiên: số hỏng giữ số cũ; nhảy lớn phải hai phiên liền mới nhận; chia tách nhân theo; mã mới lấy số cổ phiếu từ vốn hóa', () => {
  const st = { A: [490, 200, 1000] }, one = (T, c, n, s) => M.step(s || st, [{ code: 'A', floor: 'HOSE', totalRoom: T, currentRoom: c }], { A: n });
  eq(one(490, 0, 1000).s.A, [490, 200, 1000], 'nguồn quên ghi'); eq(one(490, 600, 1000).s.A, [490, 200, 1000]); eq(one(0, 0, 1000).r.HOSE, [200, 1000, 1]); eq(one(490, 285, 1000).s.A, [490, 205, 1000]);
  const j = one(490, 390, 1000); eq(j.s.A, [490, 200, 1000, 0.1]); eq(one(490, 391, 1000, j.s).s.A, [490, 99, 1000]); eq(one(490, 289, 1000, j.s).s.A, [490, 201, 1000]);
  eq(one(980, 580, 2000).s.A, [980, 400, 2000]); eq(one(0, 0, 2000).s.A, [490, 400, 2000]); eq(one(300, 100, 1000).s.A, [300, 200, 1000], 'hạ trần');
  const m = M.step({}, [{ code: 'M', floor: 'HOSE', totalRoom: 49, currentRoom: 39 }, { code: 'N', floor: 'HOSE', totalRoom: 0, currentRoom: 0 }, { code: 'U', floor: 'UPCOM', totalRoom: 49, currentRoom: 1 }], { M: 98, N: 100, U: 100 }); eq([m.s, m.r.HOSE], [{ M: [49, 10, 100] }, [10, 100, 1]], 'trần quen thuộc 49%');
  eq(one(490, 0, 1000, { A: [490, 485, 1000] }).s.A, [490, 490, 1000], 'hết room thật');
});
test('tự lấy nguồn: thiếu phiên thì đợi, đủ thì cộng', async () => {
  thin = true; ok((await M.daily(Z, {})).wait); thin = false;
  const h = await M.history(['A', 'B', 'D'], '2026-12-28'), r = await M.daily(Z, h.s); ok(!r.wait && r.r.HOSE[2] === 303 && r.r.HNX[2] === 0, JSON.stringify(r.r)); near(r.s.A[1], 20e7 + (DATES.length - 1) * 1e5, 1);
});
test('index.ts: không chứa khóa, phải có mã của lịch, hai file ghim cùng commit và giống bản đang có', () => {
  const idx = fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-own/index.ts'), 'utf8'), l = Array.from(idx.matchAll(/^import 'https[^\n]*?vietstock-terminal\/([^\/']+)\/([^']+)';/gm)), rev = l[0][1]; eq(l.map((m) => m[2]), ['js/foreign-own.js', 'supabase/functions/vst-own/own.js']);
  ok(/^[0-9a-f]{40}$/.test(rev) && l.every((m) => m[1] === rev)); ok(!/service_role|SERVICE_ROLE|sb_secret/i.test(idx)); ok(idx.indexOf("reply(401") < idx.indexOf('O.history'));
  const g = (f) => cp.spawnSync('git', ['show', rev + ':' + f], { cwd: ROOT, encoding: 'utf8' }); if (g('CLAUDE.md').status === 0) l.forEach((m) => ok(g(m[2]).stdout === fs.readFileSync(path.join(ROOT, m[2]), 'utf8'), m[2] + ' đã đổi: đẩy lên, đổi REV trong index.ts rồi triển khai lại vst-own'));
});
(async () => { for (const [n, f] of jobs) { try { await f(); pass++; console.log('✓ ' + n); } catch (e) { fail++; console.log('✗ ' + n + '\n  ' + (e.stack || e).split('\n').slice(0, 4).join('\n  ')); } } console.log(pass + ' đạt, ' + fail + ' hỏng'); process.exit(fail ? 1 : 0); })();
