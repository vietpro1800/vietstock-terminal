// "Xem số liệu có sẵn" của Xếp hạng cơ bản: chạy js/powerrank-page.js và js/admin.js thật trên DOM rút gọn với máy chủ giả
// (tests/powerrank-shared-sample.js): node tests/powerrank-shared.test.js. RLS thật: mục 6b, 12 supabase/schema.sql.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..'), eq = assert.strictEqual, dom = require('./mini-dom');
const G = globalThis;
G.window = G;
['config', 'exchanges', 'data', 'powerrank'].forEach((f) => require(path.join(root, 'js', f + '.js')));
const S = require('./powerrank-shared-sample.js'), pr = VST.powerrank, PS = VST.PowerrankStore;
const mem = {};
const kv = { getMany: async (ks) => { const o = {}; ks.forEach((k) => { if (mem[k] != null) o[k] = mem[k]; }); return o; }, setMany: async (o) => { Object.assign(mem, o); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }

const cfg = VST.config.powerrank;
const scoreOf = (cos, kind) => pr.score(cos, Object.assign({}, kind === 'bank' ? { ivFactor: cfg.bank.ivFactor, weights: cfg.bank.weights, listedExchanges: cfg.bank.listedExchanges }
  : { ivFactor: cfg.ivFactor, weights: cfg.weights, excludeSectors: cfg.excludeSectors }, { kind: kind, prices: { HPG: 25, VCB: 60 }, macro: 5 }));

(async function () {
  await test('Gói rồi mở lại: đúng số liệu, đúng điểm và thứ hạng', () => ['corp', 'bank'].forEach(function (k) {
    const cos = pr.mergeCompanies([pr.parseTable(S.table(k)).companies]);
    const back = pr.unpackCompanies(JSON.parse(JSON.stringify(pr.packCompanies(cos))), k);
    assert.deepStrictEqual(back, cos);
    const a = scoreOf(cos, k), b = scoreOf(back, k);
    assert(a.rows.length >= 5, k + ' có ' + a.rows.length + ' mã');
    assert.deepStrictEqual(b.rows.map((r) => [r.rank, r.symbol, r.total]), a.rows.map((r) => [r.rank, r.symbol, r.total]));
  }));

  const db = S.makeDb(), at = Date.UTC(2026, 11, 13, 9);
  S.seedFiles(db, at);
  const st = (uid) => new PS({ client: S.client(db, uid), kv: kv });
  const kinds = () => ({ corp: pr.packCompanies(pr.parseTable(S.table('corp')).companies) });
  await test('Chỉ admin ghi được; ghi một lần mỗi bộ file, bộ mới thì xóa bản cũ, không đụng file gốc', async function () {
    await assert.rejects(() => st('2').saveShared(at, kinds));
    eq(await st('1').saveShared(at, kinds), true);
    eq(await st('1').saveShared(at, () => { throw new Error('không được gói lại'); }), false);
    await st('1').saveShared(at + 5, kinds);
    assert.deepStrictEqual(Object.keys(db.objects).filter((n) => n.startsWith('shared/')), ['shared/' + (at + 5) + '-v1.json.gz']);
    eq(Object.keys(db.objects).length, 5);
  });
  await test('Tài khoản được bật: xem được bản xử lý, lần sau không tải lại, không đọc được file gốc', async function () {
    const d = await st('2').loadShared();
    eq(d.kinds.corp.rows.length, 28); eq(d.savedAt, at + 5);
    db.log.length = 0; eq((await st('2').loadShared()).savedAt, at + 5); eq(db.log.length, 0);
    eq(await st('2').load(), null);
    const api = S.client(db, '2').storage.from('powerrank');
    assert((await api.download('files/' + at + '-0.csv')).error); assert((await api.download('manifest.json')).error);
  });
  await test('Bị tắt, bị khóa, không có mục Xếp hạng: không xem được, bản giữ trên máy bị xóa', async function () {
    for (const uid of ['4', '5']) { await st('2').loadShared(); assert(mem['pr.shared.v1']); eq(await st(uid).loadShared(), null); eq(mem['pr.shared.v1'], null); }
    await st('2').loadShared();
    db.profiles[1].powerrank_data = false; eq(await st('2').loadShared(), null); eq(mem['pr.shared.v1'], null); db.profiles[1].powerrank_data = true;
  });
  await test('Tên bản mới nhất; đăng xuất xóa bản đang giữ', async function () {
    eq(PS.newestShared(['9-v1.json.gz', '10-v1.json.gz', '10-v2.json.gz', 'x.txt']).path, 'shared/10-v2.json.gz'); eq(PS.newestShared(['a']), null);
    await st('2').loadShared(); await PS.forget(kv); eq(mem['pr.shared.v1'], null);
  });

  // ---------- Trang thật ----------
  const src = (f) => fs.readFileSync(path.join(root, 'js', f), 'utf8');
  function open(page, uid, base) {
    const D = dom(fs.readFileSync(path.join(root, page + '.html'), 'utf8'));
    G.document = D.document; G.localStorage = D.localStorage; G.location = { search: '', href: 'https://x/' + page + '.html' };
    G.matchMedia = () => ({ matches: false, addEventListener() {} }); G.addEventListener = () => {}; G.confirm = () => true;
    const me = base.profiles.find((p) => p.id === uid);
    VST.auth = Object.assign({}, realAuth, { client: S.client(base, uid), guard: () => Promise.resolve({ profile: me }), mountUserBar() {} });
    VST.escapeHtml = VST.escapeHtml || ((s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
    vm.runInThisContext(src(page === 'admin' ? 'admin.js' : 'powerrank-page.js'), { filename: page + '.js' });
    return D.document;
  }
  G.document = dom('<html></html>').document; G.top = G; G.location = { href: 'https://x/index.html', search: '' };
  G.document.documentElement = G.document.documentElement || { dataset: {}, classList: { add() {}, remove() {} } };
  require(path.join(root, 'js', 'auth.js'));
  const realAuth = VST.auth;
  ['indicators', 'priceboard', 'powerrank-review', 'powerrank-any', 'broker-fund', 'asset-quality', 'valuation', 'snowflake', 'tech-report', 'report-docx', 'report-edit', 'report-sheet', 'powerrank-screen', 'powerrank-profile'].forEach((f) => require(path.join(root, 'js', f + '.js')));
  VST.PowerrankStore = class extends PS { constructor(o) { super(Object.assign({ kv: kv }, o)); } };
  VST.SnowflakeSource = class { put() {} };
  VST.MarketSnapshotSource = class { getDay() { return Promise.reject(new Error('không mạng')); } };
  VST.VndirectSource = class { getHistoryBatch() { return Promise.resolve({}); } getHistory() { return Promise.reject(new Error('không mạng')); } };
  VST.ForeignSource = class {};
  // SheetJS giả: file giả lập là CSV có xuống dòng trong ô.
  const parseCsv = (t) => { const out = [[]]; let c = '', q = false; for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') q = false; else c += x; } else if (x === '"') q = true; else if (x === ',' || x === '\n') { out[out.length - 1].push(c); c = ''; if (x === '\n') out.push([]); } else if (x !== '\ufeff') c += x; } out[out.length - 1].push(c); return out; };
  G.XLSX = { read: (b) => ({ SheetNames: ['S'], Sheets: { S: parseCsv(new TextDecoder().decode(b)) } }), utils: { sheet_to_json: (s) => s } };

  const web = S.makeDb(); S.seedFiles(web, at);
  const ranks = (d) => d.getElementById('pr-list').querySelectorAll('tr[data-symbol]').map((r) => r.dataset.symbol).join();
  const info = (d) => d.getElementById('pr-info').textContent;
  let adminRanks = '';
  await test('Trang của admin: nạp bộ đã lưu như cũ và tự ghi bản xem, file gốc giữ nguyên', async function () {
    const before = Object.keys(web.objects).filter((n) => /^(files|manifest)/.test(n)).join();
    const d = open('powerrank', '1', web); await wait(600);
    adminRanks = ranks(d); assert(adminRanks.split(',').length === 28, info(d));
    assert(web.objects['shared/' + at + '-v1.json.gz'], web.log.join());
    assert(/đang xem đúng bộ này/.test(info(d)), info(d));
    eq(Object.keys(web.objects).filter((n) => /^(files|manifest)/.test(n)).join(), before);
  });
  await test('Tài khoản được bật: mở trang là có cùng bảng xếp hạng, không ghi gì lên máy chủ', async function () {
    web.log.length = 0;
    const d = open('powerrank', '2', web); await wait(400);
    eq(ranks(d), adminRanks); assert(/Số liệu có sẵn, cập nhật lúc/.test(info(d)), info(d)); assert(!/\.csv/.test(info(d)));
    eq(d.getElementById('pr-file-label').textContent, 'Dùng file của riêng bạn');
    assert(web.log.every((x) => x.startsWith('get shared/')), web.log.join());
  });
  await test('File công ty chứng khoán: admin nạp thêm, lưu lại, không đè file trùng tên, tài khoản khác có số để làm báo cáo', async function () {
    const csv = (rows) => rows.map((r) => r.map((c) => (/[",\n]/.test(String(c == null ? '' : c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c == null ? '' : c)).join(',')).join('\n');
    const db2 = S.makeDb(); S.seedFiles(db2, at);
    const old = JSON.parse(await db2.objects['manifest.json'].text()).files.map((f) => f.name);
    let d = open('powerrank', '1', db2); await wait(600);
    const f = new File([csv(S.secTable())], old[0]); // FiinPro đặt tên theo ngày nên trùng tên file doanh nghiệp đã lưu
    const inp = d.getElementById('pr-file'); inp.files = [f]; inp.dispatch('change'); await wait(700);
    eq(ranks(d), adminRanks); assert(/4 công ty chứng khoán, số tới Q3\/2026/.test(info(d)), info(d));
    const names = JSON.parse(await db2.objects['manifest.json'].text()).files.map((x) => x.name);
    eq(names.length, 3); old.forEach((n) => assert(names.indexOf(n) >= 0, n)); assert(names.some((n) => /\(công ty chứng khoán\)\.csv$/.test(n)), names.join());
    d = open('powerrank', '1', db2); await wait(600);
    eq(ranks(d), adminRanks); assert(/4 công ty chứng khoán/.test(info(d)), info(d));
    d = open('powerrank', '2', db2); await wait(500);
    eq(ranks(d), adminRanks); assert(/4 công ty chứng khoán/.test(info(d)), info(d));
    const s = d.getElementById('pr-search'); s.value = 'chứng khoán'; s.dispatch('input'); await wait(400);
    const box = d.getElementById('pr-any').textContent;
    assert(/Có nền cơ bản từ file FiinPro/.test(box) && /ACBS[^]*Chưa niêm yết/.test(box), box);
  });
  await test('Quản trị: tắt một tài khoản, trang của người đó về tự nạp file; bật lại thì xem được', async function () {
    const a = open('admin', '1', web); await wait(200);
    const box = (id) => a.querySelector('tr[data-key="' + id + '"]').querySelector('input[data-shared]');
    eq(a.querySelectorAll('input[data-shared]').length, 6);
    assert('disabled' in box('1').attrs && 'checked' in box('1').attrs, 'admin luôn bật, không sửa được');
    const flip = async (id, on) => { const b = box(id); b.checked = on; b.dispatch('change'); await wait(120); };
    const pages = web.profiles[2].pages.join();
    await flip('3', false); eq(web.profiles[2].powerrank_data, false); eq(web.profiles[1].powerrank_data, true); eq(web.profiles[2].pages.join(), pages);
    let d = open('powerrank', '3', web); await wait(300);
    eq(ranks(d), ''); eq(d.getElementById('pr-file-label').textContent, 'Nạp file FiinPro');
    web.profiles[2].powerrank_data = true; d = open('powerrank', '3', web); await wait(300); eq(ranks(d), adminRanks);
  });
  await test('Quản trị: tắt / bật tất cả gồm cả tài khoản mới, không đổi admin và quyền mở trang', async function () {
    const a = open('admin', '1', web); await wait(200);
    const pages = JSON.stringify(web.profiles.map((p) => p.pages));
    const hit = async (v) => { a.querySelector('button[data-all="' + v + '"]').click(); await wait(200); };
    await hit('off'); eq(web.profiles.map((p) => +p.powerrank_data).join(''), '10000'); eq(web.page_defaults[0].powerrank_data, false);
    assert(!('checked' in a.querySelector('tr[data-key="2"]').querySelector('input[data-shared]').attrs));
    await hit('on'); eq(web.profiles.map((p) => +p.powerrank_data).join(''), '11111'); eq(web.page_defaults[0].powerrank_data, true);
    eq(JSON.stringify(web.profiles.map((p) => p.pages)), pages);
  });
  await test('schema.sql: tài khoản thường chỉ được cấp quyền đọc shared/, không có quyền ghi', function () {
    const sql = fs.readFileSync(path.join(root, 'supabase', 'schema.sql'), 'utf8');
    const pol = sql.match(/create policy "powerrank[^;]+;/g);
    eq(pol.length, 5);
    pol.forEach((p) => assert(/is_admin\(\)/.test(p) || (/for select/.test(p) && /name like 'shared\/%'/.test(p) && /can_view_powerrank_data\(\)/.test(p)), p));
  });
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  process.exit(fail ? 1 : 0);
})();
