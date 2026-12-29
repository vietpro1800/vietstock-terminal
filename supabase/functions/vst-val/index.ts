// Máy chủ trung gian: lịch sử định giá cho thẻ Dải định giá (Supabase Edge Function, Deno).
// Trình duyệt không gọi thẳng được Vietcap IQ (cần Origin riêng, chặn CORS) → hàm này gọi hộ và trả JSON gọn.
//
// GET /functions/v1/vst-val?symbol=HPG     Header: Authorization: Bearer <access token>, apikey: <publishable key>
//   cổ phiếu → { symbol, source: 'vietcap', quarterly: [[năm, quý, vốn hóa (đồng), số CP, P/E, P/B, P/S, P/CF]] } cũ → mới
//              (bội số 4 quý gần nhất tại cuối mỗi quý, Vietcap IQ company/<mã>/statistics-financial, từ khoảng 2018)
//   VNINDEX  → { symbol, source: 'vietcap', daily: { pe: [['YYYY-MM-DD', v]], pb: [...] } }
//              (Vietcap IQ market-watch/index-valuation, P/E từ 2009, P/B từ khoảng 2016)
// GET ?insider=HPG,VCB&from=YYYY-MM-DD  (tối đa 30 mã) → { source, by: { HPG: [dòng giao dịch nội bộ], … }, failed: [mã lỗi] }
//              lãnh đạo, người liên quan, cổ đông lớn (Vietcap IQ company/<mã>/insider-transaction, 60 dòng mới nhất): đăng ký, đã giao dịch, trước, sau.
//              Dùng cho công bố HOSE vì HOSE để số trong tệp quét ảnh.
// GET ?health=1 (không cần đăng nhập): chỉ báo từng nguồn gọi được không, số dòng có từng bội số và tên trường (không trả số liệu).
//
// Chỉ người dùng đăng nhập + `active` + được cấp mục Tổng quan (`overview`) hoặc Đồ thị kỹ thuật (`dashboard`); admin mọi mục.
// Không dùng khóa bí mật. ALLOWED_ORIGINS (tùy chọn, không bí mật) thêm origin được phép.
import { dealSymbols, parseDeals, parseIndexSeries, parseStats } from './val.ts';

const DEFAULT_ORIGINS = [
  'https://vietpro1800.github.io', 'https://vntradepro.github.io', 'https://tradingnew.github.io',
  'http://localhost:8765', 'http://127.0.0.1:8765',
];
const IQ = 'https://iq.vietcap.com.vn/api/iq-insight-service/v1/';
const INDEXES = ['VNINDEX'];
const TIMEOUT_MS = 15_000;
const CACHE_MS = 6 * 3600_000;
const FAIL_MS = 5 * 60_000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const HEADERS: Record<string, string> = {
  'User-Agent': UA,
  Accept: 'application/json, text/plain, */*',
  Origin: 'https://trading.vietcap.com.vn',
  Referer: 'https://trading.vietcap.com.vn/',
};
const PAGES = ['overview', 'dashboard'];

const cache = new Map<string, { at: number; ok: boolean; body: string }>();
const authCache = new Map<string, number>();
let health: { at: number; body: string } | null = null;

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

function json(req: Request, status: number, data: unknown): Response {
  return new Response(typeof data === 'string' ? data : JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) },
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

// Người dùng đăng nhập, active và được cấp một trong PAGES (giống vst-ticks; quyền thật theo RLS bảng profiles).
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
  if (authCache.size > 500) authCache.delete(authCache.keys().next().value as string);
  return ok;
}

async function iq(path: string): Promise<any> {
  const res = await fetchT(IQ + path, { headers: HEADERS });
  if (!res.ok) throw new Error('vietcap ' + res.status);
  const j = await res.json();
  if (j && j.successful === false) throw new Error('vietcap ' + (j.code ?? '') + ' ' + String(j.msg || j.exception || '').slice(0, 80));
  return j;
}

async function load(symbol: string): Promise<Record<string, unknown>> {
  if (INDEXES.includes(symbol)) {
    const q = 'market-watch/index-valuation?comGroupCode=' + symbol + '&indexCode=' + symbol + '&timeFrame=ALL&type=';
    const [pe, pb] = await Promise.all([iq(q + 'PE').then(parseIndexSeries), iq(q + 'PB').then(parseIndexSeries).catch(() => [])]);
    if (pe.length < 20 && pb.length < 20) throw new Error('vietcap: empty');
    return { symbol, source: 'vietcap', daily: { pe, pb } };
  }
  const quarterly = parseStats(await iq('company/' + encodeURIComponent(symbol) + '/statistics-financial'));
  if (quarterly.length < 4) throw new Error('vietcap: empty');
  return { symbol, source: 'vietcap', quarterly };
}

const DEAL_MAX = 30;
const DEAL_MS = 2 * 3600_000;
const deals = new Map<string, { at: number; rows: Record<string, unknown>[] }>();
async function insider(symbols: string[], from: string): Promise<Record<string, unknown>> {
  const by: Record<string, unknown[]> = {};
  const failed: string[] = [];
  const todo = symbols.slice();
  const worker = async () => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      let hit = deals.get(s);
      if (!hit || Date.now() - hit.at > DEAL_MS) {
        try {
          hit = { at: Date.now(), rows: parseDeals(await iq('company/' + s + '/insider-transaction?page=0&size=60')) };
          deals.set(s, hit);
          if (deals.size > 500) deals.delete(deals.keys().next().value as string);
        } catch (e) {
          if (!hit) failed.push(s); // còn bản cũ thì dùng bản cũ
          console.log('insider', s, String((e as Error).message || e).slice(0, 80));
        }
      }
      if (hit) by[s] = from ? hit.rows.filter((r) => String(r.publicDate).slice(0, 10) >= from) : hit.rows;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { source: 'vietcap', by, failed };
}

async function healthCheck(): Promise<string> {
  if (health && Date.now() - health.at < 10 * 60_000) return health.body;
  const one = async (sym: string) => {
    try {
      const d: any = await load(sym);
      if (d.daily) return { ok: true, rows: d.daily.pe.length, pb: d.daily.pb.length };
      // Số quý có từng bội số (P/E, P/B, P/S, P/CF) — chỉ đếm, không trả số liệu.
      const has = (i: number) => d.quarterly.filter((r: unknown[]) => r[i] != null).length;
      return { ok: true, rows: d.quarterly.length, pe: has(4), pb: has(5), ps: has(6), pcf: has(7) };
    } catch (e) {
      return { ok: false, error: String((e as Error).message || e).slice(0, 120) };
    }
  };
  // Tên trường của một dòng RATIO_TTM (chỉ tên, không có giá trị) để phát hiện Vietcap đổi tên trường.
  const keys = await iq('company/HPG/statistics-financial').then((j: any) => {
    const list = Array.isArray(j?.data) ? j.data : [];
    const r = list.find((x: any) => x && x.ratioType === 'RATIO_TTM') || list[0];
    return r ? Object.keys(r).sort() : [];
  }).catch(() => []);
  // Giao dịch nội bộ: chỉ đếm số dòng, số dòng có lượng cổ phiếu.
  const deal = await iq('company/HPG/insider-transaction?page=0&size=60').then((j: unknown) => {
    const l = parseDeals(j);
    return { ok: true, rows: l.length, qty: l.filter((r) => Number(r.shareRegister) > 0 || Number(r.shareAcquire) !== 0).length };
  }).catch((e: Error) => ({ ok: false, error: String(e.message || e).slice(0, 120) }));
  const [stock, index] = await Promise.all([one('HPG'), one('VNINDEX')]);
  health = { at: Date.now(), body: JSON.stringify({ stock, index, deal, keys }) };
  return health.body;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'GET') return json(req, 405, { error: 'method' });
  const url = new URL(req.url);
  if (url.searchParams.get('health') === '1') return json(req, 200, await healthCheck());
  const ask = url.searchParams.get('insider');
  const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
  const list = ask == null ? null : dealSymbols(ask, DEAL_MAX);
  if (ask != null && !list) return json(req, 400, { error: 'insider' });
  if (!list && !/^[A-Z0-9]{3,10}$/.test(symbol)) return json(req, 400, { error: 'symbol' });
  try {
    if (!(await authorized(req))) return json(req, 401, { error: 'auth' });
  } catch {
    return json(req, 401, { error: 'auth' });
  }
  if (list) {
    const from = url.searchParams.get('from') || '';
    const r = await insider(list, /^\d{4}-\d\d-\d\d$/.test(from) ? from : '');
    return json(req, (r.failed as string[]).length === list.length ? 502 : 200, r);
  }
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < (hit.ok ? CACHE_MS : FAIL_MS)) return json(req, hit.ok ? 200 : 502, hit.body);
  try {
    const body = JSON.stringify(await load(symbol));
    cache.set(symbol, { at: Date.now(), ok: true, body });
    if (cache.size > 600) cache.delete(cache.keys().next().value as string);
    return json(req, 200, body);
  } catch (e) {
    const msg = String((e as Error).message || e);
    console.log(symbol, msg);
    const body = JSON.stringify({ error: 'upstream', detail: msg.slice(0, 160) });
    // Còn bản cũ thì trả bản cũ.
    if (hit && hit.ok) return json(req, 200, hit.body);
    cache.set(symbol, { at: Date.now(), ok: false, body });
    return json(req, 502, body);
  }
});
