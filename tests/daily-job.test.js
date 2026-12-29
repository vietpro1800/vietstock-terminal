// Kiểm thử phần tính sẵn mỗi phiên (supabase/functions/vst-daily) với nguồn giả: node tests/daily-job.test.js
const fs = require('fs'), cp = require('child_process'), path = require('path'), ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
const idx = fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-daily/index.ts'), 'utf8'), sql = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8');
const files = Array.from(idx.matchAll(/^import 'https[^\n]*?vietstock-terminal\/([^\/']+)\/([^']+)';/gm));
files.forEach((m) => require(path.join(ROOT, m[2])));
const J = VST.dailyJob, U = VST.universe.info, DAY = 86400000, LAST = '2026-12-28';
let pass = 0, failn = 0; const jobs = [], test = (n, f) => jobs.push([n, f]);
const ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };

const { CWT, cwBars, ALL, series, net, store, runAll } = require('./daily-sample.js')(VST, ok);

test('chỉ chạy ngày thường từ 16:05 giờ VN', () => {
  eq(J.due(Date.parse('2026-12-28T09:00:00Z')), null); eq(J.due(Date.parse('2026-12-28T09:10:00Z')), LAST); eq(J.due(Date.parse('2026-12-27T10:00:00Z')), null); eq(J.due(Date.parse('2026-12-28T17:30:00Z')), null, 'qua nửa đêm');
});
test('ngày nghỉ, nguồn chưa có phiên thì đợi, không ghi gì', async () => { net.empty = true; const r = await J.step({ day: LAST, parts: [], ds: null, tam: null }); net.empty = false; ok(r.wait && !r.rows); });
test('làm đủ các phần rồi dừng, thứ tự: danh sách, Quant, từng nhóm, xong', async () => {
  const { log, r } = await runAll(LAST), ds = JSON.parse(store.ds); ok(r.done); eq(log.slice(0, 3), ['ds', 'quant', 'diem']); eq(log[log.length - 1], 'xong'); eq(log.length, ds.groups.length + 7);
  eq(ds.groups.reduce((n, g) => n + g.length, 0), ALL.length); eq(new Set([].concat(...ds.groups)).size, ALL.length, 'trùng mã');
});
test('chỉ số lọc mã đúng bằng js/scan.js trên cùng nến', () => {
  const s = JSON.parse(store.ds).groups[0][5], c = JSON.parse(store.c0), row = c.r.find((x) => x[0] === s), from = new Date(Date.parse(LAST) - 420 * DAY).toISOString().slice(0, 10);
  const m = VST.scan.metrics(series(s).filter((b) => b.date >= from).map((b) => ({ time: Date.parse(b.date) / 1000, open: b.adOpen, high: b.adHigh, low: b.adLow, close: b.adClose, volume: b.nmVolume }))), v = (k) => row[1 + c.f.indexOf(k)], p6 = (x) => +x.toPrecision(6);
  eq([v('price'), v('rsi'), v('ma50'), v('c20'), v('value20'), v('ph20')], [m.price, m.rsi, m.ma[50], m.chg[20], m.value20, m.prevHigh[20]].map(p6)); eq(row.length, c.f.length + 1); ok(v('earn') && v('pe') > 0, 'thiếu lợi nhuận quý, P/E');
});
test('Quant: điểm, điểm mua, Mua gì ngày mai', () => {
  const q = JSON.parse(store.quant); ok(q.rows.length > 100 && q.rows.every((r) => r[1] >= 0 && r[1] <= 100 && r.length === 5 + q.parts.length)); eq(q.t, LAST); ok(q.buyTotal >= q.buy.length && q.buy.every((r) => VST.edge.isBuy(r.k) && r.ly.length)); eq(q.mai.length, VST.tomorrow.GROUPS ? VST.tomorrow.GROUPS.length : q.mai.length); eq([q.sell.diem, q.sell.lo], [70, 7]);
});
test('bảng điểm 61 phiên, sổ điểm mua: khớp phần Quant cùng phiên', () => {
  const d = JSON.parse(store.diem), q = JSON.parse(store.quant); ok(d.days.length === 61 && d.times.every((t) => t > 0)); eq(Object.keys(d.rows).length, q.rows.length);
  q.rows.slice(0, 50).forEach((r) => { eq(d.rows[r[0]][0], r[1]); eq(d.hist[r[0]][0][60], r[1]); }); ok(d.keys.includes('brk20') && d.led.length > 5 && d.recent.all[0] > 100 && d.facts.earn.map && d.facts.pe.map); ok(store.diem.length < 700000, 'diem ' + store.diem.length);
});
test('mẫu hình: chỉ nhóm mã sôi động, trong 10 phiên', () => {
  const ds = JSON.parse(store.ds), m = Object.keys(store).filter((k) => /^m\d/.test(k)); eq(m.length, ds.m); ok(ds.m < ds.groups.length);
  const l = [].concat(...m.map((k) => JSON.parse(store[k]).r)), x = JSON.parse(store.xong); ok(l.length > 50); l.forEach((r) => r[2].forEach((h) => { ok(x.mau[h[0]] && h[3] < 10 && h[13] >= 0 && h[13] <= 100, JSON.stringify(h)); }));
});
test('thống kê mẫu hình cả nhóm trùng bộ quét của trang; chạy thử danh mục', () => {
  const ds = JSON.parse(store.ds), P = VST.patterns, c = VST.config.patterns.vn, from = Date.parse(LAST) - 420 * DAY, t = JSON.parse(store.thu), m = JSON.parse(store.tkmau);
  const ses = P.session({ minPct: c.minPct, year: 250, minValue: c.statMin * 1e6, cuts: c.cuts.map((x) => x * 1e6) }); ses.rows([].concat(...ds.groups.slice(0, ds.m)).map((s) => [s, series(s).filter((b) => Date.parse(b.date) >= from).map((b) => ({ time: Date.parse(b.date) / 1000, open: b.adOpen, high: b.adHigh, low: b.adLow, close: b.adClose, volume: b.nmVolume }))]));
  const w = JSON.parse(JSON.stringify(ses.finish())); eq(m.symbols, w.symbols); eq(m.base, w.base); Object.keys(w.byId).forEach((id) => { eq(m.byId[id].n, w.byId[id].n, id); eq(m.byId[id].h[10].ex, w.byId[id].h[10].ex, id); });
  eq(t.runs.map((x) => x.id), ['auto', 'trend', 'bottom', 'money']); const x = t.runs[1], up = P.PRESETS.find((p) => p.id === 'trend'), r = ses.sim(Object.assign({}, t.cfg, { index: null, ids: up.ids })); ok(Math.abs(r.metrics.total - x.m.total) < 0.02, r.metrics.total + ' ' + x.m.total); ok(x.kieu.length === 6 && x.thang.length > 6, x.kieu.length + ' ' + x.thang.length);
});
test('kiểm chứng chứng quyền: giống hệt js/cw-study.js chạy trên cả thị trường', () => {
  const C = VST.cwStudy, k = JSON.parse(store.kcw), sec = (d) => Date.parse(d) / 1000, bars = {}, under = {}, cfg = VST.config.warrants, terms = CWT.map((t) => ({ sym: t.code, under: t.underlyingAsset, strike: t.exercisePrice, ratio: 4, type: 'C', maturity: t.expiryDate, last: t.lastTradingDate }));
  const from = new Date(Date.parse(LAST) - cfg.studyDays * DAY).toISOString().slice(0, 10); CWT.forEach((t) => { bars[t.code] = cwBars(t).filter((b) => b.date >= from).map((b) => ({ time: sec(b.date), open: b.open, close: b.close, volume: b.nmVolume })); under[t.underlyingAsset] = series(t.underlyingAsset).map((b) => ({ time: sec(b.date), open: b.adOpen, close: b.adClose, volume: 1 })); });
  const set = C.build({ terms, bars, under }, { rate: cfg.rate }), n = k.r.split(';').length; eq(k.count, CWT.length); ok(n > 1000, String(n));
  k.holds.forEach((h, i) => { const r = C.returns(set, { hold: h, stop: 0, fee: cfg.fee, tax: cfg.tax, minValue: k.min }), m = k.r.split(';').map((x) => x.split(',')[3 + i]).filter((x) => x !== ''), w = r.filter((x) => x != null); eq(m.length, w.length, 'giữ ' + h); ok(Math.abs(m.reduce((a, x) => a + +x, 0) / m.length / 1000 - w.reduce((a, x) => a + x, 0) / w.length) < 1e-3); });
});
test('phần phụ hỏng hai lần thì bỏ qua, không chặn phần xong', () => {
  const ds = JSON.parse(store.ds), all = Object.keys(store).filter((k) => !['xong', 'thu', 'kcw'].includes(k)); eq(J.next(all, ds), 'thu'); eq(J.mark(all, 'thu'), { thux1: '1' }); eq(J.next(all.concat('thux1'), ds), 'thu'); eq(J.mark(all.concat('thux1'), 'thu'), { thux2: '1' }); eq(J.next(all.concat('thux1', 'thux2'), ds), 'kcw'); eq(J.next(all.concat('thu', 'kcw'), ds), 'xong'); eq(J.mark(all, 'c0'), null);
});
test('kích thước một phiên dưới 2 MB, mỗi phần dưới giới hạn của bảng', () => { let n = 0; Object.keys(store).forEach((k) => { ok(/^[a-z]+[0-9]{0,2}$/.test(k)); ok(store[k].length < 2e6, k); n += k === 'tam' ? 0 : store[k].length; }); ok(n < 2e6, 'phiên ' + n); console.log('    (giả lập: ' + Math.round(n / 1024) + ' KB)'); });
test('một nhóm thiếu quá nửa giá thì báo lỗi, để lượt sau làm lại', async () => { const f = globalThis.fetch; globalThis.fetch = async (u) => (String(u).includes('adOpen') ? { ok: true, json: async () => ({ data: [] }) } : f(u)); let e = null; try { await J.step({ day: LAST, parts: ['ds', 'tam', 'quant'], ds: store.ds, tam: store.tam }); } catch (x) { e = x; } globalThis.fetch = f; ok(e && /thiếu giá/.test(e.message)); });
test('index.ts không chứa khóa, mọi file ghim cùng một commit; SQL chặn anon', () => {
  const rev = files[0][1], g = (f) => cp.spawnSync('git', ['show', rev + ':' + f], { cwd: ROOT, encoding: 'utf8' }); ok(/^[0-9a-f]{40}$/.test(rev), rev);
  if (g('CLAUDE.md').status === 0) { files.forEach((m) => ok(g(m[2]).status === 0, 'commit ghim không có ' + m[2])); const f = 'supabase/functions/vst-daily/job.js'; ok(g(f).stdout === fs.readFileSync(path.join(ROOT, f), 'utf8'), 'job.js đã đổi: đẩy lên, đổi REV trong index.ts rồi triển khai lại vst-daily'); }
  ok(files.length === 17 && new Set(files.map((m) => m[1])).size === 1); ok(!/service_role|SERVICE_ROLE|sb_secret/i.test(idx)); const s = sql.slice(sql.indexOf('-- 18. ')).split('\n-- 19. ')[0];
  ok(/enable row level security/.test(s) && /revoke all on public\.daily_scan from anon, authenticated/.test(s)); ok((s.match(/perform public\.daily_job_check\(p_token\)/g) || []).length === 2); ok(!/create policy/.test(s));
});

(async () => { for (const [n, f] of jobs) { try { await f(); pass++; console.log('  ✓ ' + n); } catch (e) { failn++; console.log('  ✗ ' + n + '\n    ' + (e.stack || e).split('\n').slice(0, 4).join('\n    ')); } } console.log((failn ? 'HỎNG ' + failn : 'ĐẠT') + ' ' + pass + '/' + jobs.length); process.exit(failn ? 1 : 0); })();
