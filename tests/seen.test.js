// Kiểm thử "đang online / online bao lâu trước" (js/seen.js, js/admin.js, mục 15 supabase/schema.sql): node tests/seen.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..'), G = globalThis, dom = require('./mini-dom.js');
const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');
G.window = G;
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const eq = assert.strictEqual;

// Đồng hồ và hẹn giờ giả: tick(ms) chạy các hẹn giờ tới hạn theo thứ tự.
function rig(rpc) {
  let now = 1000000, id = 0, jobs = [];
  const on = {}, doc = { hidden: false, addEventListener: (t, f) => { on[t] = f; } }, calls = [];
  const ctx = { window: null, document: doc, Date: { now: () => now, parse: Date.parse }, isFinite, Math, console,
    setTimeout: (f, ms) => { jobs.push({ id: ++id, at: now + ms, f }); return id; }, clearTimeout: (x) => { jobs = jobs.filter((j) => j.id !== x); },
    setInterval: (f, ms) => { jobs.push({ id: ++id, at: now + ms, f, every: ms }); return id; } };
  ctx.window = ctx;
  vm.runInNewContext(src('js/seen.js'), ctx);
  const client = { rpc: async (fn, a) => { calls.push({ fn, page: a.p_page, at: now }); return rpc ? rpc(calls.length) : { error: null }; } };
  return { seen: ctx.VST.seen, client, calls, doc,
    show: (v) => { doc.hidden = !v; on.visibilitychange(); },
    tick: async (ms) => {
      const end = now + ms;
      for (;;) {
        const j = jobs.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!j) break;
        now = j.at;
        if (j.every) j.at += j.every; else jobs = jobs.filter((x) => x !== j);
        j.f();
        await new Promise((r) => setImmediate(r));
      }
      now = end;
    } };
}

(async function () {
  G.document = dom('<html></html>').document;
  vm.runInThisContext(src('js/seen.js'));
  const S = G.VST.seen, pages = [{ id: 'quant', label: 'Quant' }], now = Date.UTC(2026, 11, 27, 6);
  const at = (ms, page) => ({ page: page === undefined ? 'quant' : page, seen_at: new Date(now - ms).toISOString() });
  const M = 60000, H = 60 * M, D = 24 * H;

  await test('Chữ hiện theo khoảng cách', function () {
    eq(S.status(at(5000), now, pages).text, 'Đang online · đang xem Quant');
    eq(S.status(at(-3000, null), now, pages).text, 'Đang online');
    eq(S.status(at(149000), now, pages).online, true);
    eq(S.status(at(150000), now, pages).text, 'Online 2 phút trước · xem Quant');
    eq(S.status(at(59.9 * M), now, pages).text, 'Online 59 phút trước · xem Quant');
    eq(S.status(at(2.9 * H, 'la'), now, pages).text, 'Online 2 giờ trước');
    eq(S.status(at(3 * D + H, 'dungnuoc'), now, pages).text, 'Online 3 ngày trước · xem Đế Chế Việt');
    eq(S.status(undefined, now, pages).text, 'Chưa có dữ liệu online');
    eq(S.status({ seen_at: 'x' }, now, pages).known, false);
  });

  await test('Chưa có dòng online: dùng lần mở web / đăng nhập từ Supabase Auth', function () {
    const iso = (ms) => new Date(now - ms).toISOString(), t = (l) => S.status(undefined, now, pages, l).text;
    eq(t({ signed_in_at: iso(11 * H), active_at: iso(H + M) }), 'Mở web 1 giờ trước');
    eq(t({ signed_in_at: iso(2 * D), active_at: null }), 'Đăng nhập 2 ngày trước');
    eq(t({ signed_in_at: iso(2 * D), active_at: iso(2 * D) }), 'Đăng nhập 2 ngày trước');
    eq(t({ signed_in_at: null, active_at: null }), 'Chưa từng đăng nhập');
    eq(t(null), 'Chưa có dữ liệu online');
    eq(S.status(at(H), now, pages, { signed_in_at: iso(M) }).text, 'Online 1 giờ trước · xem Quant');
    const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    eq(S.order(rows, { d: at(3 * H) }, now, { a: { signed_in_at: null }, b: { signed_in_at: iso(D) }, c: { signed_in_at: iso(D), active_at: iso(H) } }).map((r) => r.id).join(''), 'cdba');
  });

  await test('Xếp: đang online trước (giữ thứ tự cũ), rồi gần đây hơn, chưa có dữ liệu cuối', function () {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })), seen = { b: at(3 * H), c: at(60000), d: at(5000), e: at(H) };
    eq(S.order(rows, seen, now).map((r) => r.id).join(''), 'cdeba');
    eq(S.count(rows, seen, now), 2);
  });

  await test('Ghi khi mở, khi đổi trang (chờ dừng lại), mỗi phút; tab ẩn thì không ghi', async function () {
    const r = rig();
    r.seen.start(r.client, 'overview');
    await r.tick(2500);
    eq(r.calls.length, 1); eq(r.calls[0].fn, 'touch_seen'); eq(r.calls[0].page, 'overview');
    ['quant', 'rrg', 'macro'].forEach((p) => r.seen.page(p));
    await r.tick(20000);
    eq(r.calls.map((c) => c.page).join(), 'overview,macro');
    await r.tick(10 * 60000);
    assert(r.calls.length >= 11 && r.calls.length <= 13, r.calls.length + ' lần ghi sau 10 phút');
    for (let i = 1; i < r.calls.length; i++) assert(r.calls[i].at - r.calls[i - 1].at >= 15000, 'ghi quá dày');
    const n = r.calls.length;
    r.show(false); await r.tick(30 * 60000); eq(r.calls.length, n);
    r.show(true); await r.tick(100); eq(r.calls.length, n + 1);
    for (let i = 0; i < 20; i++) { r.show(false); r.show(true); await r.tick(200); }
    eq(r.calls.length, n + 1);
  });

  await test('Máy chủ lỗi: giãn dần, tối đa 15 phút, không ném lỗi; được lại thì về nhịp cũ', async function () {
    let ok = false;
    const r = rig((k) => { if (ok) return { error: null }; if (k % 2) throw new Error('mất mạng'); return { error: { code: 'PGRST202' } }; });
    r.seen.start(r.client, 'quant');
    await r.tick(3 * H);
    assert(r.calls.length <= 16, r.calls.length + ' lần thử trong 3 giờ');
    ok = true; await r.tick(16 * 60000);
    const n = r.calls.length; await r.tick(5 * 60000); assert(r.calls.length - n >= 4);
  });

  await test('Khung và Đế Chế Việt có gọi ghi; các trang nạp seen.js trước file dùng nó', function () {
    assert(/VST\.seen\.start\(VST\.auth\.client, current\)/.test(src('js/shell.js')) && /VST\.seen\.page\(id\)/.test(src('js/shell.js')));
    assert(/VST\.seen\.start\(VST\.auth\.client, 'dungnuoc'\)/.test(src('js/dn-boot.js')));
    [['index.html', 'shell.js'], ['admin.html', 'admin.js'], ['dungnuoc.html', 'dn-boot.js']].forEach(function (x) {
      const s = src(x[0]), i = s.indexOf('src="js/seen.js'); assert(i > 0 && i < s.indexOf('src="js/' + x[1]), x[0]);
    });
  });

  await test('schema.sql: tài khoản không ghi thẳng, chỉ admin đọc, giờ do máy chủ đặt', function () {
    const s = src('supabase/schema.sql').split(/^-- 15\. /m)[1].split(/^-- 16\. /m)[0];
    assert(/enable row level security/.test(s) && /revoke all on public\.user_seen from anon, authenticated/.test(s));
    assert(!/grant (insert|update|delete|all)/i.test(s));
    eq((s.match(/create policy/g) || []).length, 1); assert(/for select to authenticated\s+using \(\(select public\.is_admin\(\)\)\)/.test(s));
    assert(/values \(me, pg, now\(\)\)/.test(s) && /revoke execute on function public\.touch_seen\(text\) from public, anon/.test(s));
  });

  // ---------- Trang Quản trị thật trên DOM rút gọn, máy chủ giả ----------
  G.top = G; G.location = { href: 'https://x/index.html', search: '' };
  G.document.documentElement = G.document.documentElement || { dataset: {}, classList: { add() {}, remove() {} } };
  G.VST.config = { supabase: {} };
  require(path.join(root, 'js', 'auth.js'));
  const realAuth = G.VST.auth, P = require('./powerrank-shared-sample.js'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ticks = [], realInterval = G.setInterval;
  function open(db) {
    const D = dom(src('admin.html'));
    G.document = D.document; G.localStorage = D.localStorage; ticks.length = 0;
    G.setInterval = (f) => { ticks.push(f); return 0; };
    G.VST.auth = Object.assign({}, realAuth, { client: P.client(db, '1'), guard: () => Promise.resolve({ profile: db.profiles[0] }), mountUserBar() {} });
    vm.runInThisContext(src('js/admin.js'), { filename: 'admin.js' });
    return D.document;
  }
  const lines = (d) => d.querySelectorAll('.user-row').map((r) => r.dataset.id + ':' + (r.querySelector('.user-seen') ? r.querySelector('.user-seen').textContent : '-'));

  await test('Quản trị: chưa có bảng thì như cũ; có bảng thì hiện, xếp, tự cập nhật tại chỗ', async function () {
    const db = P.makeDb();
    db.profiles.forEach((p) => { if (p.status === 'pending') p.status = 'active'; });
    let d = open(db); await wait(200);
    eq(lines(d).filter((x) => !x.endsWith(':-')).length, 0); eq(d.getElementById('online').hidden, true); eq(d.getElementById('notice').hidden, true);

    const seen = (id, ms, page) => ({ user_id: id, page: page, seen_at: new Date(Date.now() - ms).toISOString() });
    db.user_seen = [seen('1', 1000, 'admin'), seen('3', 4000, 'quant'), seen('2', 5 * M + 1000, 'rrg')];
    d = open(db); await wait(200);
    const l = lines(d);
    assert(/^[13]:Đang online/.test(l[0]) && /^[13]:Đang online/.test(l[1]), l.join(' | ')); eq(l[2], '2:Online 5 phút trước · xem RRG');
    assert(l.slice(3).every((x) => x.endsWith('Chưa có dữ liệu online'))); eq(d.getElementById('online').textContent, '2 đang online');

    const first = d.querySelector('.user-row');
    db.user_seen[1] = seen('3', 10 * M, 'quant'); db.user_seen[2] = seen('2', 0, 'macro');
    ticks.forEach((f) => f()); await wait(100);
    assert(lines(d).includes('2:Đang online · đang xem Vĩ mô') && lines(d).includes('3:Online 10 phút trước · xem Quant'), lines(d).join(' | '));
    assert(d.querySelector('.user-row') === first && lines(d).map((x) => x[0]).join() === l.map((x) => x[0]).join(), 'không xếp lại khi tự cập nhật');
  });
  await test('Quản trị: hiện lần đăng nhập gần nhất; hàm chỉ trả dòng cho admin', async function () {
    const db = P.makeDb(); db.user_seen = [];
    db.logins = db.profiles.map((p, i) => ({ user_id: p.id, signed_in_at: i ? (i === 4 ? null : new Date(Date.now() - i * D - 1000).toISOString()) : new Date().toISOString(), active_at: null }));
    const d = open(db); await wait(200);
    const row = (id) => d.querySelector('.user-row[data-id="' + id + '"]') || d.querySelectorAll('.user-row').find((r) => r.dataset.id === id);
    eq(row('2').querySelector('.user-seen').textContent, 'Đăng nhập 1 ngày trước');
    assert(/^Đăng nhập gần nhất \d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(row('2').querySelector('.user-login').textContent));
    eq(row('5').querySelector('.user-login').textContent, 'Chưa từng đăng nhập');
    const s = src('supabase/schema.sql').split(/^-- 16\. /m)[1];
    assert(/where \(select public\.is_admin\(\)\)/.test(s) && /revoke execute on function public\.account_logins\(\) from public, anon/.test(s));
  });
  G.setInterval = realInterval;

  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  process.exit(fail ? 1 : 0);
})();
