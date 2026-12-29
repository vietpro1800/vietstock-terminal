// Kiểm thử máy chủ MCP (supabase/functions/vst-mcp/server.ts) với Supabase và VNDirect giả, cùng khối "Kết nối Claude" (js/mcp-key.js): node tests/mcp-fn.test.js
// MCP_DB=<cổng Postgres đã nạp mục 17 schema.sql> thì mã được kiểm bằng hàm SQL thật (cần psql).
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'supabase/functions/vst-mcp');
const index = fs.readFileSync(path.join(DIR, 'index.ts'), 'utf8'), src = fs.readFileSync(path.join(DIR, 'server.ts'), 'utf8');
const FILES = Array.from(fs.readFileSync(path.join(DIR, 'all.js'), 'utf8').matchAll(/^import '(\.[^']+\.js)';/gm)).map((m) => path.posix.join('supabase/functions/vst-mcp', m[1])); // đúng thứ tự máy chủ nạp
let pass = 0, fail = 0, handler = null, state = 'ok', dbDown = false;
const jobs = [], test = (n, f) => jobs.push([n, f]);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); };
const ok = (x, m) => { if (!x) throw new Error(m || 'sai'); };
const SERVICE = 'service-key', KEY = 'tc' + 'ab12'.repeat(12), HASH = crypto.createHash('sha256').update(KEY).digest('hex');
const seen = [], logs = [], hits = [];
const MODERN = '2026-07-28', M = 'io.modelcontextprotocol/';

async function post(body, o) {
  o = Object.assign({ key: KEY }, o);
  const h = Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, o.path ? {} : { Authorization: 'Bearer ' + o.key }, o.headers);
  const r = await handler(new Request('https://f/vst-mcp' + (o.path || ''), { method: o.method || 'POST', headers: h, body: o.method && o.method !== 'POST' ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }));
  const t = await r.text();
  return { status: r.status, headers: r.headers, body: t ? JSON.parse(t) : null };
}
const rpc = (method, params, id) => ({ jsonrpc: '2.0', id: id === undefined ? 1 : id, method: method, params: params });
const meta = (x) => Object.assign({ _meta: { [M + 'protocolVersion']: MODERN, [M + 'clientInfo']: { name: 't', version: '1' }, [M + 'clientCapabilities']: {} } }, x);

test('mã: nhận qua Bearer, x-api-key, cuối đường dẫn; sai, thiếu thì 401; máy chủ chỉ thấy bản băm', async () => {
  eq((await post(rpc('ping'))).status, 200);
  eq((await post(rpc('ping'), { path: '/' + KEY })).status, 200);
  eq((await post(rpc('ping'), { path: '?x=1', headers: { 'x-api-key': KEY } })).status, 200);
  for (const o of [{ key: 'tc' + '0'.repeat(48) }, { key: 'x' }, { path: '/tc12' }, { path: '?key=' + KEY }]) eq((await post(rpc('tools/list'), o)).status, 401, JSON.stringify(o));
  ok(seen.length && seen.every((x) => /^[0-9a-f]{64}$/.test(x.p_hash)), 'chỉ gửi bản băm');
});
test('quá lượt thì 429, cơ sở dữ liệu hỏng thì 503, không có lượt nào lọt qua', async () => {
  state = 'slow'; let r = await post(rpc('tools/list')); eq([r.status, r.headers.get('retry-after')], [429, '60']); state = 'ok';
  dbDown = true; r = await post(rpc('tools/list')); eq(r.status, 503); dbDown = false;
});
test('GET 405, trang lạ 403, JSON hỏng, quá dài, gọi theo lô, thông báo', async () => {
  eq((await post(null, { method: 'GET' })).status, 405); eq((await post(rpc('ping'), { headers: { Origin: 'https://la.vn' } })).status, 403); eq((await post(rpc('ping'), { headers: { Origin: 'https://claude.ai' } })).status, 200);
  eq((await post('{hỏng')).status, 400); eq((await post('"' + 'x'.repeat(41000) + '"')).status, 413); eq((await post([rpc('ping')])).status, 400);
  const n = await post({ jsonrpc: '2.0', method: 'notifications/initialized' }); eq([n.status, n.body], [202, null]);
});
test('bản cũ: initialize → tools/list → tools/call', async () => {
  let r = (await post(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } }))).body.result;
  eq([r.protocolVersion, r.serverInfo.name, !!r.capabilities.tools, 'resultType' in r], ['2025-06-18', 'thaochi-stock', true, false]);
  eq((await post(rpc('initialize', { protocolVersion: '2024-01-01' }))).body.result.protocolVersion, '2025-11-25');
  r = (await post(rpc('tools/list'))).body.result; eq(r.tools.map((t) => t.name).slice(0, 24), ['ket_qua_quy', 'gia_dinh_gia', 'so_cuoi_phien', 'chi_bao_ky_thuat', 'so_hai_tham_lam', 'dai_dinh_gia', 'vi_mo_viet_nam', 'vi_mo_the_gioi', 'lich_kinh_te', 'hang_hoa', 'xep_hang_co_ban', 'danh_muc_gia_lap', 'loc_ma', 'diem_mua', 'mau_hinh', 'doc_nen', 'doc_net_ve', 've_do_thi', 'doc_y_kien', 'luu_y_kien', 'xoa_net_cu', 'chung_quyen', 'ban_tin_cw', 'phai_sinh']); eq(r.tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name), ['ve_do_thi', 'luu_y_kien', 'xoa_net_cu']);
  r = (await post(rpc('tools/call', { name: 'gia_dinh_gia', arguments: { ma: 'AAA' } }, 'x7'))).body; eq(r.id, 'x7');
  const d = JSON.parse(r.result.content[0].text); eq([d.co_phieu[0].ma, d.co_phieu[0].gia_dong, !!r.result.isError], ['AAA', 10500, false]);
  eq((await post(rpc('la'))).body.error.code, -32601); eq((await post(rpc('tools/call', { name: 'xoa' }))).body.error.code, -32602);
});
test('bản 2026-07-28: server/discover, resultType, header lệch, phiên bản lạ', async () => {
  const H = (m, n) => ({ headers: Object.assign({ 'MCP-Protocol-Version': MODERN, 'Mcp-Method': m }, n ? { 'Mcp-Name': n } : {}) });
  let r = (await post(rpc('server/discover', meta()), H('server/discover'))).body.result; eq([r.resultType, r.supportedVersions, r.cacheScope, r._meta[M + 'serverInfo'].name], ['complete', [MODERN], 'private', 'thaochi-stock']);
  r = (await post(rpc('tools/list', meta()), H('tools/list'))).body.result; eq([r.resultType, r.tools.length >= 24, r.ttlMs > 0], ['complete', true, true]);
  r = (await post(rpc('tools/call', meta({ name: 'gia_dinh_gia', arguments: { ma: 'AAA' } })), H('tools/call', 'gia_dinh_gia'))).body.result; eq([r.resultType, r.content[0].type, 'ttlMs' in r], ['complete', 'text', false]);
  r = await post(rpc('tools/list', meta()), H('tools/call')); eq([r.status, r.body.error.code], [400, -32020]);
  r = await post(rpc('tools/call', meta({ name: 'gia_dinh_gia', arguments: {} })), H('tools/call', 'so_cuoi_phien')); eq(r.body.error.code, -32020);
  r = await post(rpc('tools/list', { _meta: { [M + 'protocolVersion']: '2099-01-01' } })); eq([r.status, r.body.error.code, r.body.error.data.supported], [400, -32022, [MODERN]]);
  eq((await post(rpc('la', meta()), H('la'))).status, 404);
});
test('tham số sai trả câu rõ; nguồn hỏng không để Claude tự điền số', async () => {
  let r = (await post(rpc('tools/call', { name: 'ket_qua_quy', arguments: { ma: '???' } }))).body.result; ok(r.isError && /3 ký tự/.test(r.content[0].text));
  r = (await post(rpc('tools/call', { name: 'ket_qua_quy', arguments: { ma: 'HONG' .slice(0, 3) } }))).body.result; ok(r.isError && /đừng tự điền số/.test(r.content[0].text), JSON.stringify(r));
});
test('đường đọc cơ sở dữ liệu: chỉ các bảng và thư mục cho phép, chỉ đọc, gửi khóa máy chủ', async () => {
  const H = VST.mcp.host; hits.length = 0; eq(await H.rest('macro_store?select=key'), [{ ok: 1 }]); eq(await H.list('powerrank', 'shared'), ['a.gz']); eq((await H.file('powerrank', 'shared/1-v1.json.gz')).byteLength, 3);
  eq(hits.map((h) => h.method), ['GET', 'POST', 'GET']); ok(hits.every((h) => h.key === SERVICE)); eq(hits[1].url, '/storage/v1/object/list/powerrank');
  for (const f of [() => H.rest('mcp_keys?select=hash'), () => H.rest('game_state?select=*'), () => H.rest('rpc/mcp_new_key'), () => H.list('la', ''), () => H.file('powerrank', 'files/1-0.xlsx'), () => H.file('powerrank', 'shared/../manifest.json')]) { let e = null; try { await f(); } catch (x) { e = x; } ok(e && /lạ/.test(e.message), String(f)); }
  eq(hits.length, 3);
});
test('đường ghi: chỉ các hàm jarvis_* đã khai, gửi khóa máy chủ; chữ ký đổi theo nội dung', async () => {
  const H = VST.mcp.host; hits.length = 0; eq(await H.rpc('jarvis_read', { p_symbol: 'HPG' }), { ok: 1 }); eq([hits[0].method, hits[0].url, hits[0].key], ['POST', '/rest/v1/rpc/jarvis_read', SERVICE]);
  for (const n of ['jarvis_owner', 'mcp_new_key', 'jarvis_read/../mcp_new_key', '']) { let e = null; try { await H.rpc(n, {}); } catch (x) { e = x; } ok(e && /hàm lạ/.test(e.message), n); } eq(hits.length, 1);
  const a = await H.sign('a'); ok(/^[0-9a-f]{64}$/.test(a) && a === await H.sign('a') && a !== await H.sign('b'));
});
test('không ghi mã ra nhật ký; mã nguồn không có khóa', () => {
  ok(!logs.join('\n').includes(KEY) && !logs.join('\n').includes(HASH), 'lộ mã trong nhật ký'); ok(!/eyJ|sb_secret|tc[0-9a-f]{48}/.test(src + index));
});
test('các tệp ghim đúng một mã commit và khớp bản đang có', () => {
  const revs = Array.from(new Set(index.match(/vietstock-terminal\/([^/']+)\//g))); eq(revs.length, 1); const rev = revs[0].split('/')[1]; ok(/^[0-9a-f]{40}$/.test(rev), rev);
  const g = (f) => cp.spawnSync('git', ['show', rev + ':' + f], { cwd: ROOT, encoding: 'utf8' });
  if (g('CLAUDE.md').status !== 0) return; // bản tải nông
  FILES.filter((f) => f.startsWith('supabase/')).concat(['all.js', 'sec.ts', 'server.ts'].map((n) => 'supabase/functions/vst-mcp/' + n)).forEach((f) => ok(g(f).stdout === fs.readFileSync(path.join(ROOT, f), 'utf8'), f + ' đã đổi: đẩy lên, đổi REV trong index.ts rồi triển khai lại vst-mcp'));
  FILES.forEach((f) => ok(g(f).status === 0, 'commit ghim không có ' + f));
});
test('khối Kết nối Claude: chữ theo trạng thái', () => {
  const v = globalThis.VST.mcpKey.view; eq(v(undefined).state, 'none'); eq(v(null).state, 'off'); ok(/chưa hỏi lần nào/.test(v({ created_at: '2026-12-28T02:00:00Z', last_at: null }).text)); ok(/hôm nay 7 lượt/.test(v({ created_at: '2026-12-28T02:00:00Z', last_at: '2026-12-28T03:00:00Z', today_n: 7 }).text));
});

(async () => {
  const realFetch = globalThis.fetch;
  const srv = http.createServer((q, s) => { let b = ''; q.on('data', (x) => { b += x; }).on('end', () => {
    const send = (c, x) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(x)); };
    if (/^\/rest\/v1\/rpc\/jarvis_/.test(q.url)) { hits.push({ url: q.url, method: q.method, key: q.headers.apikey }); return send(200, { ok: 1 }); }
    if (/^\/(rest\/v1\/macro_store|storage)/.test(q.url)) { hits.push({ url: q.url, method: q.method, key: q.headers.apikey }); if (/object\/powerrank/.test(q.url)) { s.writeHead(200); return s.end('abc'); } return send(200, q.method === 'POST' ? [{ name: 'a.gz' }] : [{ ok: 1 }]); }
    if (dbDown || q.url !== '/rest/v1/rpc/mcp_check' || q.headers.apikey !== SERVICE) return send(500, {});
    const a = JSON.parse(b); seen.push(a);
    if (process.env.MCP_DB) return send(200, state === 'slow' ? 'slow' : cp.execFileSync('psql', ['-h', '127.0.0.1', '-p', process.env.MCP_DB, '-U', 'postgres', '-Atc', "set role service_role; select public.mcp_check('" + a.p_hash + "')"], { encoding: 'utf8' }).trim().split('\n').pop());
    send(200, a.p_hash === HASH ? state : 'no');
  }); }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  if (process.env.MCP_DB) cp.execFileSync('psql', ['-h', '127.0.0.1', '-p', process.env.MCP_DB, '-U', 'postgres', '-qc', "insert into public.mcp_keys (id, hash) values (1, '" + HASH + "') on conflict (id) do update set hash = excluded.hash, minute_n = 0, day_n = 0"]);
  globalThis.window = globalThis;
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: SERVICE })[k] }, serve: (f) => { handler = f; } };
  const today = new Date(Date.now() + 7 * 3600000 - 86400000).toISOString().slice(0, 10);
  globalThis.fetch = async (u, o) => {
    if (String(u).startsWith(base)) return realFetch(u, o);
    if (/financial_/.test(u)) throw new Error('mạng ' + KEY.slice(0, 0));
    return { ok: true, json: async () => ({ data: /stock_prices/.test(u) ? [{ code: 'AAA', date: today, floor: 'HOSE', basicPrice: 10, close: 10.5, high: 10.5, low: 10, nmVolume: 1, nmValue: 1e9, ptValue: 0 }] : [], totalPages: 1 }) };
  };
  ['error', 'log', 'warn'].forEach((k) => { const f = console[k]; console[k] = (...a) => { logs.push(a.join(' ')); if (!/^vst-mcp/.test(String(a[0]))) f(...a); }; });
  FILES.concat('js/mcp-key.js').forEach((f) => require(path.join(ROOT, f)));
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vstm-')), 'server.mts');
  fs.writeFileSync(tmp, src.replace(/^import '[^\n]+\n/gm, ''));
  process.removeAllListeners('warning');
  await import(require('url').pathToFileURL(tmp).href);
  for (const [n, f] of jobs) { try { await f(); pass++; } catch (e) { fail++; console.log('✗ ' + n + '\n  ' + e.message); } }
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.'); srv.close(); process.exit(fail ? 1 : 0);
})();
