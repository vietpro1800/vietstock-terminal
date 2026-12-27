// Người cầm trịch các trò chơi online của trang Trò chơi (Supabase Edge Function, Deno).
// POST /functions/v1/vst-games  { a: 'create'|'join'|'get'|'back'|'start'|'act'|'tick'|'next'|'say'|'leave', … } → { room, me, hand, now } | { err }
// Header: Authorization: Bearer <access token>, apikey: <publishable key>. Chỉ tài khoản `active` được cấp mục `games` (admin mọi mục).
//
// Luật chơi dùng đúng các tệp js/games/*.js của web, ghim theo mã commit REV (đổi luật: đổi REV rồi triển khai lại; kiểm thử: node tests/games-fn.test.js).
// Chia bài, xúc xắc, kiểm nước đi, giờ lượt đều chạy ở đây; bài của người khác không bao giờ có trong câu trả lời.
// Khóa service_role do Supabase tự cấp cho hàm qua biến môi trường, không nằm trong mã nguồn. Triển khai với --no-verify-jwt (hàm tự kiểm đăng nhập).
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/cards.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/tienlen.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/phom.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/tycoon.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/estate.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/duel.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/chess.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/xiangqi.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/go.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/b777ad4d35d5e36b0ead9bc1fcc833dce9bc25a5/js/games/server.js';

const DEFAULT_ORIGINS = [
  'https://vietpro1800.github.io', 'https://vntradepro.github.io', 'https://tradingnew.github.io',
  'http://localhost:8765', 'http://127.0.0.1:8765',
];
const BASE = Deno.env.get('SUPABASE_URL') || '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PLAYER_MS = 60_000;

const players = new Map<string, { until: number; uid: string; name: string }>();
const recent = new Map<string, number[]>();

function origins(): string[] {
  const env = Deno.env.get('ALLOWED_ORIGINS');
  return env ? env.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_ORIGINS;
}
function cors(req: Request): Record<string, string> {
  const o = req.headers.get('Origin') || '';
  const h: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-region',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (origins().includes(o)) h['Access-Control-Allow-Origin'] = o;
  return h;
}
function json(req: Request, status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) },
  });
}

// Gọi hàm SQL (chỉ service_role gọi được, mục 14 supabase/schema.sql).
async function rpc(name: string, args: Record<string, unknown>): Promise<any> {
  const res = await fetch(BASE + '/rest/v1/rpc/' + name, {
    method: 'POST', body: JSON.stringify(args),
    headers: { 'Content-Type': 'application/json', apikey: SERVICE, Authorization: 'Bearer ' + SERVICE },
  });
  if (!res.ok) throw new Error('rpc ' + name + ' ' + res.status + ' ' + (await res.text()).slice(0, 200));
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

// Người gọi: token hợp lệ → { uid, name }, chưa được cấp mục Trò chơi → null.
async function player(req: Request): Promise<{ uid: string; name: string } | null> {
  const auth = req.headers.get('Authorization') || '';
  const token = /^Bearer\s+\S+/.test(auth) ? auth.replace(/^Bearer\s+/, '') : '';
  const apikey = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!token || !apikey) return null;
  const c = players.get(token);
  if (c && c.until > Date.now()) return c;
  const u = await fetch(BASE + '/auth/v1/user', { headers: { Authorization: 'Bearer ' + token, apikey } });
  if (!u.ok) return null;
  const user = await u.json();
  if (!user || !UUID.test(user.id || '')) return null;
  const p = await rpc('game_player', { p_user: user.id });
  if (!p || !p.ok) return null;
  const who = { until: Date.now() + PLAYER_MS, uid: user.id as string, name: (p.name as string) || 'Người chơi' };
  players.set(token, who);
  if (players.size > 300) players.delete(players.keys().next().value as string);
  return who;
}
// Tối đa 25 lượt gọi / 5 giây mỗi tài khoản.
function tooFast(uid: string): boolean {
  const now = Date.now(), list = (recent.get(uid) || []).filter((t) => now - t < 5000);
  list.push(now);
  recent.set(uid, list);
  if (recent.size > 300) recent.delete(recent.keys().next().value as string);
  return list.length > 25;
}

const roomOf = (r: any) => ({
  id: r.id, code: r.code, game: r.game, status: r.status, host: r.host, opts: r.opts, seats: r.seats, view: r.view, version: r.version,
  deadline: r.deadline ? Date.parse(r.deadline) : null, updated: Date.parse(r.updated_at),
});
const store = {
  async load(id: string) {
    if (!UUID.test(id || '')) return null;
    const x = await rpc('game_load', { p_id: id });
    return x ? { room: roomOf(x.room), state: x.state || null } : null;
  },
  async idOf(code: string) {
    if (!/^[A-Z0-9]{5}$/.test(code)) return null;
    const res = await fetch(BASE + '/rest/v1/game_rooms?select=id&code=eq.' + code, { headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE } });
    const rows = res.ok ? await res.json() : [];
    return rows[0] ? rows[0].id : null;
  },
  create: (room: unknown) => rpc('game_create', { p_room: room }),
  save: (room: unknown, state: unknown, ver: number, scores: unknown[]) => rpc('game_save', { p_room: room, p_state: state, p_version: ver, p_scores: scores || [] }),
  async remove(id: string) {
    await fetch(BASE + '/rest/v1/game_rooms?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE } });
  },
  tidy: (uid: string) => rpc('game_tidy', { p_user: uid }),
  list: () => Promise.resolve([]),   // trang tự đọc bảng game_rooms, game_scores theo RLS
  scores: () => Promise.resolve([]),
};

const rng = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
const server = (globalThis as any).VST.gameServer.make({ store, rng, uuid: () => crypto.randomUUID(), timed: true });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  // GET ?health=1 (không cần đăng nhập): chỉ báo luật đã nạp và gọi được cơ sở dữ liệu, không trả dữ liệu nào.
  if (req.method === 'GET' && new URL(req.url).searchParams.get('health')) {
    const db = await rpc('game_load', { p_id: '00000000-0000-0000-0000-000000000000' }).then(() => true).catch((e) => { console.error('health', e.message); return false; });
    return json(req, 200, { ok: db, db, games: Object.keys((globalThis as any).VST.gameServer.ENGINES) });
  }
  if (req.method !== 'POST') return json(req, 405, { err: 'Chỉ nhận POST.' });
  try {
    const text = await req.text();
    if (text.length > 2000) return json(req, 413, { err: 'Yêu cầu quá dài.' });
    let body: any = null;
    try { body = JSON.parse(text); } catch { return json(req, 400, { err: 'Yêu cầu không hợp lệ.' }); }
    const who = await player(req);
    if (!who) return json(req, 403, { err: 'Tài khoản chưa được mở mục Trò chơi.' });
    if (tooFast(who.uid)) return json(req, 429, { err: 'Bạn bấm nhanh quá, chờ một chút.' });
    return json(req, 200, await server.call({ uid: who.uid, name: who.name }, body));
  } catch (e) {
    console.error('vst-games', e instanceof Error ? e.message : String(e));
    return json(req, 500, { err: 'Máy chủ trò chơi đang bận, thử lại sau giây lát.' });
  }
});
