// Kiểm thử hàm máy chủ vst-games (supabase/functions/vst-games/index.ts) với Supabase giả: node tests/games-fn.test.js
// Đăng nhập, quyền mục 'games', chia bài kín, ghi đụng nhau, CORS. GAMES_DB=<module có rpc(tên, tham số), rows(mã), del(id)> để chạy với Postgres thật.
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'supabase/functions/vst-games/index.ts'), 'utf8');
let pass = 0, fail = 0;
const jobs = [];
const test = (name, fn) => jobs.push([name, fn]);
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
function ok(x, msg) { if (!x) throw new Error(msg || 'sai'); }

const ID = (c) => '00000000-0000-0000-0000-00000000000' + c;
const USERS = { 'tok-a': ID('a'), 'tok-b': ID('b'), 'tok-c': ID('c'), 'tok-d': ID('d') };
const SERVICE = 'service-key', PUB = 'pub-key';
// a: admin, b: được cấp games, c: không được cấp, d: chờ duyệt.
function fakeDb() {
  const rooms = new Map(), states = new Map(), scores = [];
  const names = { [ID('a')]: ['an', true], [ID('b')]: ['binh', true], [ID('c')]: ['cam', false], [ID('d')]: ['dung', false] };
  return {
    scores: scores, states: states,
    async rpc(f, a) {
      if (f === 'game_player') { const n = names[a.p_user]; return n ? { ok: n[1], name: n[0] } : null; }
      if (f === 'game_tidy') return true;
      if (f === 'game_load') { const r = rooms.get(a.p_id); return r ? { room: r, state: states.get(a.p_id) || null } : null; }
      const row = (r) => Object.assign(JSON.parse(JSON.stringify(r)), { deadline: r.deadline ? new Date(r.deadline).toISOString() : null, updated_at: new Date().toISOString() });
      if (f === 'game_create') { for (const r of rooms.values()) if (r.code === a.p_room.code) return false; rooms.set(a.p_room.id, row(a.p_room)); return true; }
      if (f === 'game_save') {
        const r = rooms.get(a.p_room.id);
        if (!r || r.version !== a.p_version) return false;
        rooms.set(r.id, row(a.p_room)); if (a.p_state) states.set(r.id, JSON.parse(JSON.stringify(a.p_state))); a.p_scores.forEach((s) => scores.push(s));
        return true;
      }
      throw new Error('không có hàm ' + f);
    },
    async rows(code) { return Array.from(rooms.values()).filter((r) => r.code === code).map((r) => ({ id: r.id })); },
    async del(id) { rooms.delete(id); states.delete(id); },
    async state(id) { return states.get(id); },
  };
}

let handler = null, db = null, base = '';
const calls = [];
function supabase(req, res) {
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', async () => {
    const send = (s, d) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(d === undefined ? '' : JSON.stringify(d)); };
    const tok = String(req.headers.authorization || '').replace('Bearer ', ''), u = new URL(req.url, 'http://x');
    calls.push(u.pathname);
    try {
      if (u.pathname === '/auth/v1/user') return USERS[tok] && req.headers.apikey === PUB ? send(200, { id: USERS[tok] }) : send(401, {});
      if (tok !== SERVICE) return send(401, { message: 'chỉ service_role' });
      if (u.pathname.startsWith('/rest/v1/rpc/')) return send(200, await db.rpc(u.pathname.slice(13), JSON.parse(body)));
      if (req.method === 'DELETE') { await db.del(u.searchParams.get('id').slice(3)); return send(204); }
      return send(200, await db.rows(u.searchParams.get('code').slice(3)));
    } catch (e) { send(500, { message: e.message }); }
  });
}
async function call(tok, a, o) {
  o = o || {};
  const r = await handler(new Request('http://f/vst-games', { method: o.method || 'POST', body: o.method && o.method !== 'POST' ? undefined : (o.raw || JSON.stringify(a)),
    headers: Object.assign({ Origin: o.origin || 'https://vietpro1800.github.io' }, tok ? { Authorization: 'Bearer ' + tok, apikey: PUB } : {}) }));
  const t = await r.text();
  return { status: r.status, cors: r.headers.get('access-control-allow-origin'), body: t ? JSON.parse(t) : null, text: t };
}

test('kiểm tra sức khỏe: gọi được cơ sở dữ liệu', async function () {
  const r = await handler(new Request('http://f/vst-games?health=1')); eq(await r.json(), { ok: true, db: true, games: ['tl', 'ph', 'ty', 'cp', 'cv', 'ct', 'vy'] });
});
test('chưa đăng nhập, sai token, chưa được cấp, chờ duyệt đều bị từ chối', async function () {
  for (const t of [null, 'tok-x', 'tok-c', 'tok-d']) eq((await call(t, { a: 'create', game: 'tl' })).status, 403, String(t));
});
test('CORS: trang của mình được, trang lạ không, chỉ nhận POST', async function () {
  eq((await call('tok-a', { a: 'get', id: 'x' })).cors, 'https://vietpro1800.github.io'); eq((await call('tok-a', { a: 'get', id: 'x' }, { origin: 'https://la.vn' })).cors, null);
  eq((await call(null, null, { method: 'OPTIONS' })).status, 204); eq((await call('tok-a', null, { method: 'GET' })).status, 405);
  eq((await call('tok-a', null, { raw: '{hỏng' })).status, 400); eq((await call('tok-a', null, { raw: '"' + 'x'.repeat(3000) + '"' })).status, 413);
  ok((await call('tok-a', { a: 'get', id: "' or 1=1" })).body.err); ok((await call('tok-a', { a: 'join', code: '%%%%%' })).body.err);
});
for (const game of ['tl', 'ph', 'ty', 'cp']) test('hai tài khoản chơi hết một ván ' + game + ' với 2 máy', async function () {
  const A = (await call('tok-a', { a: 'create', game: game, rounds: game === 'cp' ? 20 : 10, level: 2 })).body;
  ok(/^[A-Z0-9]{5}$/.test(A.room.code)); eq(A.room.seats[0].name, 'an');
  const id = A.room.id;
  eq((await call('tok-b', { a: 'join', code: A.room.code })).body.me, 1); ok((await call('tok-b', { a: 'start', id: id })).body.err);
  let r = (await call('tok-a', { a: 'start', id: id })).body; ok(!r.err, r.err); ok(r.room.deadline > Date.now());
  const V = globalThis.VST, E = V.gameServer.ENGINES[game], tok = ['tok-a', 'tok-b'];
  const slow = [];
  let k = 0;
  for (; k < 900 && !r.room.view.g.over; k++) {
    const st = await db.state(id), s = E.turn(st);
    ok(s === 0 || s === 1, 'lượt phải là của người thật');
    const other = (await call(tok[1 - s], { a: 'get', id: id })).body;
    if (game !== 'ty' && game !== 'cp') { eq(other.hand, st.hands[1 - s]); ok(!('state' in other)); }
    if (k < 3) { const bad = (await call(tok[1 - s], { a: 'act', id: id, move: E.bot(st, s, () => 0.9, 2) })).body; ok(bad.err, 'đi hộ lượt người khác'); }
    const t = Date.now();
    r = (await call(tok[s], { a: 'act', id: id, move: E.bot(st, s, () => 0.9, 2) })).body;
    slow.push(Date.now() - t);
    ok(!r.err, r.err);
    if (k % 20 === 19) await new Promise((x) => setTimeout(x, 0));
    globalThis.__clock = (globalThis.__clock || 0) + 400; // không chạm giới hạn 25 lượt / 5 giây
  }
  ok(r.room.view.g.over, 'chưa xong sau ' + k); eq(r.room.seats.map((x) => x.score), r.room.view.g.delta);
  const n = (await call('tok-b', { a: 'next', id: id })).body; eq(n.room.view.deal, 2);
  await call('tok-a', { a: 'leave', id: id });
  if (process.env.GAMES_DB) console.log(game, k + ' nước, chậm nhất', Math.max.apply(null, slow) + 'ms');
});
test('cờ hai người: phải đủ hai tài khoản, đánh tới chiếu hết, ghi thành tích, ván mới đổi bên', async function () {
  globalThis.__clock = (globalThis.__clock || 0) + 6000;
  const A = (await call('tok-a', { a: 'create', game: 'cv', min: 5, side: 0 })).body, id = A.room.id, tok = ['tok-a', 'tok-b']; eq(A.room.opts.min, 5);
  ok(/Chờ thêm/.test((await call('tok-a', { a: 'start', id: id })).body.err)); await call('tok-b', { a: 'join', code: A.room.code });
  let r = (await call('tok-a', { a: 'start', id: id })).body; ok(Math.abs(r.room.deadline - r.now - 300000) < 2000);
  const sq = (s, i) => (s.charCodeAt(i + 1) - 49) * 16 + s.charCodeAt(i) - 97;
  for (const [k, m] of ['f2f3', 'e7e5', 'g2g4', 'd8h4'].entries()) { ok((await call(tok[1 - k % 2], { a: 'act', id: id, move: { k: 'mv', m: 1 } })).body.err, 'sai lượt'); const p = globalThis.VST.chess.position({ o: {}, moves: r.room.view.g.moves }), mv = p.legalMoves().find((x) => (x & 127) === sq(m, 0) && (x >> 7 & 127) === sq(m, 2)); r = (await call(tok[k % 2], { a: 'act', id: id, move: { k: 'mv', m: mv } })).body; ok(!r.err, r.err); }
  eq([r.room.view.g.win, r.room.view.g.why, r.room.deadline], [1, 'mate', null]); if (db.scores) eq(db.scores.filter((s) => s.game === 'cv').map((s) => s.points), [-2, 2]);
  await call('tok-a', { a: 'next', id: id }); r = (await call('tok-b', { a: 'next', id: id })).body; eq([r.room.view.g.over, r.room.view.g.side], [false, [1, 0]]);
  await call('tok-a', { a: 'leave', id: id }); await call('tok-b', { a: 'leave', id: id }); r = (await call('tok-b', { a: 'join', id: id })).body; eq([r.me, r.room.view.paused], [1, false]); globalThis.__clock = (globalThis.__clock || 0) + 6000;
});
for (const [game, a, m] of [['ct', {}, 0], ['vy', { bo: 19 }, 60]]) test('cờ hai người ' + game + ': đi một nước, xin thua, người ngoài chỉ xem', async function () {
  globalThis.__clock = (globalThis.__clock || 0) + 6000;
  const id = (await call('tok-a', Object.assign({ a: 'create', game: game, min: 0, side: 1 }, a))).body.room.id; await call('tok-b', { a: 'join', id: id }); let r = (await call('tok-a', { a: 'start', id: id })).body;
  eq([r.room.view.g.turn, r.room.deadline], [1, null]); const E = globalThis.VST.gameServer.ENGINES[game], p = E.position({ o: r.room.view.g.o, moves: [] }), mv = p.legalMoves ? p.legalMoves()[0] : m;
  r = (await call('tok-b', { a: 'act', id: id, move: { k: 'mv', m: mv } })).body; eq(r.room.view.g.moves, [mv]); r = (await call('tok-a', { a: 'act', id: id, move: { k: 'resign' } })).body; eq([r.room.view.g.win, r.room.view.g.why], [1, 'resign']);
  await call('tok-a', { a: 'leave', id: id }); await call('tok-b', { a: 'leave', id: id }); ok((await call('tok-b', { a: 'get', id: id })).body.err, 'xong ván, cả hai rời thì phòng bị xóa');
  globalThis.__clock += 6000;
});
test('hai lệnh cùng lúc: chỉ một lệnh được nhận', async function () {
  const A = (await call('tok-a', { a: 'create', game: 'ty', size: 2 })).body, id = A.room.id;
  await call('tok-b', { a: 'join', code: A.room.code });
  const r = (await call('tok-a', { a: 'start', id: id })).body, t = ['tok-a', 'tok-b'][r.room.view.g.turn];
  const x = await Promise.all([1, 2, 3].map(() => call(t, { a: 'act', id: id, move: { k: 'roll' } })));
  eq(x.filter((y) => !y.body.err).length, 1);
});
test('phòng chờ: người cuối rời thì phòng bị xóa', async function () {
  const id = (await call('tok-b', { a: 'create', game: 'tl' })).body.room.id;
  await call('tok-b', { a: 'leave', id: id }); ok((await call('tok-b', { a: 'get', id: id })).body.err);
});
test('bấm dồn dập bị chặn', async function () {
  const all = await Promise.all(Array.from({ length: 40 }, () => call('tok-b', { a: 'get', id: ID('0') })));
  ok(all.some((r) => r.status === 429));
});
test('mã nguồn không có khóa, luật ghim đúng mã commit của web', function () {
  ok(!/eyJ|sb_secret/.test(src));
  const revs = Array.from(new Set(src.match(/vietstock-terminal\/([0-9a-f]{40}|__REV__)\//g)));
  eq(revs.length, 1, 'các tệp phải cùng một mã');
  const rev = revs[0].split('/')[1];
  if (rev === '__REV__') return;
  if (/(estate|duel): false/.test(fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8'))) return; // luật mới chưa triển khai: hàm đang chạy vẫn dùng bộ luật cũ, trang chơi chung bằng bàn cũ
  for (const f of ['cards', 'tienlen', 'phom', 'tycoon', 'estate', 'duel', 'chess', 'xiangqi', 'go', 'server']) {
    const g = cp.spawnSync('git', ['show', rev + ':js/games/' + f + '.js'], { cwd: ROOT, encoding: 'utf8' });
    if (g.status !== 0) return; // bản tải nông không có commit cũ: bỏ qua
    ok(g.stdout === fs.readFileSync(path.join(ROOT, 'js/games/' + f + '.js'), 'utf8'), f + '.js đã đổi: đẩy lên main, đổi REV trong index.ts rồi triển khai lại vst-games');
  }
});

(async function () {
  const srv = http.createServer(supabase).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  base = 'http://127.0.0.1:' + srv.address().port;
  db = process.env.GAMES_DB ? require(process.env.GAMES_DB) : fakeDb();
  const realNow = Date.now;
  Date.now = () => realNow() + (globalThis.__clock || 0);
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: SERVICE })[k] }, serve: (f) => { handler = f; } };
  ['cards', 'tienlen', 'phom', 'tycoon', 'estate', 'duel', 'chess', 'xiangqi', 'go', 'server'].forEach((f) => require(path.join(ROOT, 'js/games', f + '.js')));
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vstg-')), 'index.mts');
  fs.writeFileSync(tmp, src.replace(/^import 'https:[^\n]+\n/gm, ''));
  process.removeAllListeners('warning');
  await import(require('url').pathToFileURL(tmp).href);
  for (const [name, fn] of jobs) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  srv.close(); if (db.end) await db.end();
  process.exit(fail ? 1 : 0);
})();
