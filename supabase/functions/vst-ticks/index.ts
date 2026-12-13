// Máy chủ trung gian: lịch sử khớp lệnh trong ngày của một mã (Supabase Edge Function, Deno).
// Trình duyệt không gọi thẳng được các API khớp lệnh (chặn CORS / cần Origin riêng) → hàm này gọi hộ và trả JSON gọn.
//
// GET /functions/v1/vst-ticks?symbol=HPG
//   Header: Authorization: Bearer <access token người dùng>, apikey: <publishable key>
// → { symbol, source, trades: [[giây Unix, giá (nghìn đồng), KL, 'M' | 'B' | ''], ...] cũ → mới }
//   'M' = mua chủ động, 'B' = bán chủ động, '' = ATO/ATC/không rõ.
//
// Chỉ người dùng đã đăng nhập, có hồ sơ `active` và được cấp mục Tổng quan hoặc Đồ thị kỹ thuật (admin: mọi mục) mới gọi được
// (kiểm bằng chính token của họ + RLS bảng profiles).
// Không dùng khóa bí mật nào: SUPABASE_URL có sẵn trong môi trường hàm, apikey lấy từ yêu cầu (khóa công khai).
// Nguồn thử lần lượt: Vietcap (market-watch/LEData) → TCBS (stock-insight intraday). Định dạng theo mã nguồn vnstock.
// Biến môi trường tùy chọn (không bí mật): ALLOWED_ORIGINS = danh sách origin cho phép, cách nhau dấu phẩy.

const DEFAULT_ORIGINS = ['https://vietpro1800.github.io', 'http://localhost:8765', 'http://127.0.0.1:8765'];
const CACHE_MS = 10_000;
const TIMEOUT_MS = 12_000;
const VIETCAP_LIMIT = 30000;
const VIETCAP_PAGES = 400;      // ~100 lệnh/trang → đủ cho mã thanh khoản cao nhất
const BUDGET_MS = 25_000;       // thời gian tối đa lật trang mỗi nguồn
const COVER_S = 16 * 60;        // lệnh đầu tiên trước 9:16 (sau ATO) coi như đủ từ đầu phiên
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

type Trade = [number, number, number, string];
const cache = new Map<string, { at: number; body: string }>();
const authCache = new Map<string, number>(); // token → hết hạn kiểm (ms)

function origins(): string[] {
  const env = Deno.env.get('ALLOWED_ORIGINS');
  return env ? env.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_ORIGINS;
}

function cors(req: Request): Record<string, string> {
  const o = req.headers.get('Origin') || '';
  const h: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
  };
  if (origins().includes(o)) h['Access-Control-Allow-Origin'] = o;
  return h;
}

function json(req: Request, status: number, data: unknown, extra?: Record<string, string>): Response {
  return new Response(typeof data === 'string' ? data : JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req), ...(extra || {}) },
  });
}

async function fetchT(url: string, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Người dùng đăng nhập, đang active và được cấp một trong PAGES (giống VST.auth.guard, quyền thật theo RLS).
const PAGES = ['overview', 'dashboard'];
async function authorized(req: Request): Promise<boolean> {
  const auth = req.headers.get('Authorization') || '';
  const apikey = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const base = Deno.env.get('SUPABASE_URL');
  if (!base || !/^Bearer\s+\S+/.test(auth) || !apikey) return false;
  const token = auth.replace(/^Bearer\s+/, '');
  const until = authCache.get(token);
  if (until && until > Date.now()) return true;
  const h = { Authorization: 'Bearer ' + token, apikey };
  const u = await fetchT(base + '/auth/v1/user', { headers: h });
  if (!u.ok) return false;
  const user = await u.json();
  if (!user || !user.id) return false;
  const p = await fetchT(base + '/rest/v1/profiles?select=status,role,pages&id=eq.' + encodeURIComponent(user.id), { headers: h });
  if (!p.ok) return false;
  const rows = await p.json();
  const r = Array.isArray(rows) ? rows[0] : null;
  const ok = !!r && r.status === 'active' &&
    (r.role === 'admin' || (Array.isArray(r.pages) && PAGES.some((id) => r.pages.includes(id))));
  if (ok) authCache.set(token, Date.now() + 5 * 60_000);
  return ok;
}

// ---------- Nguồn ----------

function vnDay0(nowSec: number): number {
  const d = new Date((nowSec + 7 * 3600) * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000 - 7 * 3600;
}
function sideOf(v: unknown): string {
  const s = String(v ?? '').trim().toUpperCase();
  if (s === 'BU' || s === 'B' || s === 'BUY' || s === 'MUA') return 'M';
  if (s === 'SD' || s === 'S' || s === 'SELL' || s === 'BAN' || s === 'BÁN') return 'B';
  return '';
}
function priceK(p: number): number { return p > 1000 ? p / 1000 : p; }
// Giờ: số giây/mili giây Unix, chuỗi ISO, hoặc 'HH:MM:SS' (giờ VN, ngày hôm nay).
function timeOf(v: unknown, day0: number): number | null {
  if (typeof v === 'number' || /^\d+$/.test(String(v))) {
    const n = Number(v);
    return n > 1e12 ? Math.floor(n / 1000) : n > 1e9 ? n : null;
  }
  const s = String(v ?? '');
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return day0 + Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0);
  const t = Date.parse(s);
  return isFinite(t) ? Math.floor(t / 1000) : null;
}

// Vietcap trả mỗi lượt một trang lệnh mới nhất (thực tế ~100 lệnh dù xin nhiều hơn) → lật trang lùi: truncTime = mốc của lệnh
// cũ nhất trang trước, đến khi chạm đầu phiên, trang không còn lệnh mới, hoặc hết số trang / thời gian cho phép.
async function vietcapPage(symbol: string, truncTime: unknown): Promise<any[]> {
  const res = await fetchT('https://trading.vietcap.com.vn/api/market-watch/LEData/getAll', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*', 'User-Agent': UA,
      Origin: 'https://trading.vietcap.com.vn', Referer: 'https://trading.vietcap.com.vn/',
    },
    body: JSON.stringify({ symbol, limit: VIETCAP_LIMIT, truncTime: truncTime ?? null }),
  });
  if (!res.ok) throw new Error('vietcap ' + res.status);
  const data = await res.json();
  return Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
}

// Phần đã lấy trong ngày (giữ trong bộ nhớ của máy chủ khi còn chạy): lượt sau chỉ lật trang tới chỗ đã có.
const vietcapDay = new Map<string, { day0: number; seen: Set<string>; trades: Trade[]; newest: number }>();

async function fromVietcap(symbol: string): Promise<Trade[]> {
  const day0 = vnDay0(Date.now() / 1000);
  const open = day0 + 9 * 3600;
  const started = Date.now();
  const prev = vietcapDay.get(symbol);
  const known = prev && prev.day0 === day0 ? prev : null;
  const seen = new Set<string>(known ? known.seen : []);
  const out: Trade[] = known ? known.trades.slice() : [];
  const stopAt = known ? known.newest : -Infinity; // trang chạm tới lệnh đã có → đủ
  let cursor: unknown = null;
  for (let page = 0; page < VIETCAP_PAGES && Date.now() - started < BUDGET_MS; page++) {
    const list = await vietcapPage(symbol, cursor);
    let added = 0, oldest = Infinity, oldestRaw: unknown = null;
    for (const r of list) {
      const raw = r.truncTime ?? r.time;
      const t = timeOf(raw, day0), p = Number(r.matchPrice ?? r.price), v = Number(r.matchVol ?? r.volume);
      if (t == null || !(p > 0) || !(v > 0)) continue;
      if (t < oldest) { oldest = t; oldestRaw = raw; }
      const key = r.id != null ? 'i' + r.id : t + '|' + p + '|' + v + '|' + (r.accumulatedVolume ?? r.accumulatedVol ?? '');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([t, priceK(p), v, sideOf(r.matchType ?? r.side)]);
      added++;
    }
    // Không có lệnh mới (API bỏ qua truncTime / hết dữ liệu) hoặc đã tới đầu phiên → dừng.
    if (!added || oldest <= open || oldest < stopAt || oldestRaw == null || oldestRaw === cursor) break;
    cursor = oldestRaw;
  }
  // Chỉ nhớ khi đã lấy trọn (chạm đầu phiên hoặc nối được với phần cũ), tránh lần sau dừng sớm ở chỗ hổng.
  const first = out.reduce((m, t) => Math.min(m, t[0]), Infinity);
  if (out.length && (known || first <= open + COVER_S)) {
    vietcapDay.set(symbol, { day0, seen, trades: out, newest: out.reduce((m, t) => Math.max(m, t[0]), 0) });
    if (vietcapDay.size > 200) vietcapDay.delete(vietcapDay.keys().next().value as string);
  }
  return out.slice();
}

async function fromTcbs(symbol: string): Promise<Trade[]> {
  const base = 'https://apipubaws.tcbs.com.vn/stock-insight/v1/intraday/' + encodeURIComponent(symbol) + '/his/paging';
  const size = 1000;
  const rows: any[] = [];
  let total = 0;
  const started = Date.now();
  for (let page = 0; page < 60 && Date.now() - started < BUDGET_MS; page++) {
    const res = await fetchT(base + '?page=' + page + '&size=' + size + '&headIndex=-1', { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error('tcbs ' + res.status);
    const j = await res.json();
    const d = Array.isArray(j?.data) ? j.data : [];
    if (!d.length) break;
    rows.push(...d);
    total = Number(j.total || j.numberOfItems) || total;
    if ((total && rows.length >= total) || d.length < size) break;
  }
  const day0 = vnDay0(Date.now() / 1000);
  const out: Trade[] = [];
  for (const r of rows) {
    const t = timeOf(r.t, day0), p = Number(r.p), v = Number(r.v);
    if (t == null || !(p > 0) || !(v > 0)) continue;
    out.push([t, priceK(p), v, sideOf(r.a)]);
  }
  return out;
}

const SOURCES: [string, (s: string) => Promise<Trade[]>][] = [['vietcap', fromVietcap], ['tcbs', fromTcbs]];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'GET') return json(req, 405, { error: 'method' });
  const symbol = (new URL(req.url).searchParams.get('symbol') || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,10}$/.test(symbol)) return json(req, 400, { error: 'symbol' });
  try {
    if (!(await authorized(req))) return json(req, 401, { error: 'auth' });
  } catch {
    return json(req, 401, { error: 'auth' });
  }
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < CACHE_MS) return json(req, 200, hit.body);
  const errors: string[] = [];
  // Lấy nguồn đầu tiên; nếu chưa phủ tới đầu phiên thì thử nguồn sau và chọn nguồn có lệnh sớm nhất (không trộn 2 nguồn).
  let best: { name: string; trades: Trade[] } | null = null;
  const open = vnDay0(Date.now() / 1000) + 9 * 3600;
  for (const [name, fn] of SOURCES) {
    try {
      const trades = await fn(symbol);
      if (!trades.length) { errors.push(name + ': empty'); continue; }
      trades.sort((a, b) => a[0] - b[0]);
      if (!best || trades[0][0] < best.trades[0][0] || (trades[0][0] === best.trades[0][0] && trades.length > best.trades.length)) {
        best = { name, trades };
      }
      if (best.trades[0][0] <= open + COVER_S) break;
      errors.push(name + ': từ ' + new Date((trades[0][0] + 7 * 3600) * 1000).toISOString().slice(11, 19));
    } catch (e) {
      errors.push(name + ': ' + String((e as Error).message || e));
    }
  }
  if (best) {
    if (errors.length) console.log(symbol, best.name, best.trades.length, errors.join('; '));
    const body = JSON.stringify({ symbol, source: best.name, trades: best.trades });
    cache.set(symbol, { at: Date.now(), body });
    return json(req, 200, body);
  }
  console.log(symbol, errors.join('; '));
  return json(req, 502, { error: 'upstream', detail: errors });
});
