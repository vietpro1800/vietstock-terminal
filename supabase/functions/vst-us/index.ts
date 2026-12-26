// Máy chủ trung gian cho mục Chứng khoán Mỹ (Supabase Edge Function, Deno).
// Nguồn giá chứng khoán Mỹ miễn phí, không cần khóa nhưng không bật CORS (trình duyệt không gọi thẳng được)
// → hàm này gọi hộ theo MẪU ĐỊA CHỈ CỐ ĐỊNH, giữ bộ nhớ đệm và trả JSON gọn (hàm thuần ở us.ts; trình duyệt đọc bằng VST.UsSource trong js/data.js).
//
// GET /functions/v1/vst-us?src=<nguồn>&...   Header: Authorization: Bearer <access token>, apikey: <publishable key>
//   src=chart&s=AAPL&range=1y&interval=1d   nến (Yahoo Finance chart v8; mã chỉ số dạng ^GSPC). Lỗi → nến ngày Nasdaq (chỉ cổ phiếu/ETF).
//       hoặc &from=<unix>&to=<unix> thay cho range.
//       → { s, name, ex, cur, tz, gmt, price, prev, t[], o[], h[], l[], c[], v[] } (t = Unix giây, giá USD)
//   src=quotes&s=SPY,QQQ,^GSPC (tối đa 40)  giá cuối + giá đóng cửa phiên trước (Yahoo spark) → { rows: [[mã, giá, đóng cửa trước, thời điểm]] }
//   src=screener                            mọi cổ phiếu niêm yết ở Mỹ (Nasdaq screener: giá, % ngày, KL, vốn hóa, ngành)
//       → { at, rows: [[mã, tên, giá, thay đổi, %, KL, vốn hóa, ngành, nhóm ngành]] }
//   src=sec&k=fin&s=AAPL   báo cáo tài chính công ty nộp cho SEC (data.sec.gov companyfacts, rút gọn) → { s, name, filed, form, f: { rev, net, eps… : [[từ, tới, giá trị]] }, shares }
//   src=sec&k=ins&s=AAPL   lãnh đạo, cổ đông lớn mua bán (30 hồ sơ Form 4 mới nhất trong 1 năm) → { s, rows: [[người, chức danh, vai trò, ngày, mã, số cp, giá, A/D, đặt sẵn]], from, total, read }
//   src=sec&k=shares       số cổ phiếu mọi công ty (nghìn, SEC frames) → { at, n, s: { AAPL: 14532182, … } }, để tính vốn hóa khi bảng giá Nasdaq không trả lời
//       SEC đòi mọi công cụ khai địa chỉ liên hệ: đọc từ secret SEC_CONTACT; chưa có thì KHÔNG gọi SEC, trả 503 { error: 'not_configured' }. Tối đa 7 lượt / giây (SEC cho 10).
// GET ?health=sec&s=KO (không cần đăng nhập): số liệu công khai của vài mã cố định (SEC_SAMPLE), để đối chiếu và xem thử (tests/preview-us-fund.html).
// GET ?health=shares&s=V,HSY: số cổ phiếu của các mã (bỏ trống: SHARES_SAMPLE).
// GET ?health=1 (không cần đăng nhập): chỉ báo từng nguồn có gọi được không (không trả số liệu).
//
// Chỉ người dùng đăng nhập + `active` + được cấp mục Chứng khoán Mỹ (`us`) hoặc Đồ thị kỹ thuật (`dashboard`); admin mọi mục.
// Không dùng khóa bí mật. ALLOWED_ORIGINS (tùy chọn) thêm origin được phép.
import { chartUrl, form4List, parseFacts, parseForm4, parseTickers, secSymbol, lastQuarters, latestFrame, sharesTable, parseNasdaqHist, parseScreener, parseSpark, parseYahooChart, sparkUrls, nasdaqHistUrl, validSymbol, type Deal } from './us.ts';

const DEFAULT_ORIGINS = [
  'https://vietpro1800.github.io', 'https://vntradepro.github.io', 'https://tradingnew.github.io',
  'http://localhost:8765', 'http://127.0.0.1:8765',
];
const TIMEOUT_MS = 15_000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const MAX_BYTES = 8_000_000;
const HEADERS: Record<string, string> = {
  'User-Agent': UA,
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
};
const NASDAQ_HEADERS: Record<string, string> = {
  ...HEADERS,
  Origin: 'https://www.nasdaq.com',
  Referer: 'https://www.nasdaq.com/',
};

const cache = new Map<string, { at: number; body: string }>();
const authCache = new Map<string, number>();
let health: { at: number; body: string } | null = null;

function origins(): string[] {
  const env = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
  return DEFAULT_ORIGINS.concat(env);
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

function reply(req: Request, status: number, body: string): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) } });
}

async function fetchT(url: string, init: RequestInit = {}, ms = TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getJson(url: string, headers: Record<string, string>, ms = TIMEOUT_MS): Promise<unknown> {
  const r = await fetchT(url, { headers }, ms);
  if (!r.ok) throw new Error('upstream_' + r.status);
  const t = await r.text();
  if (t.length > MAX_BYTES) throw new Error('too_large');
  return JSON.parse(t);
}

// Đăng nhập + active + được cấp mục `us` hoặc `dashboard` (admin: mọi mục).
async function allowed(req: Request): Promise<boolean> {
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
  if (!r || r.status !== 'active') return false;
  const pages: string[] = Array.isArray(r.pages) ? r.pages : [];
  if (r.role !== 'admin' && !pages.includes('us') && !pages.includes('dashboard')) return false;
  authCache.set(token, Date.now() + 5 * 60_000);
  if (authCache.size > 500) authCache.delete(authCache.keys().next().value as string);
  return true;
}

function cached(key: string, ttl: number): string | null {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < ttl ? hit.body : null;
}

function remember(key: string, body: string) {
  cache.set(key, { at: Date.now(), body });
  if (cache.size > 400) cache.delete(cache.keys().next().value as string);
}

const RANGES = ['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'max'];
const INTERVALS = ['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '1wk', '1mo'];

async function chart(p: URLSearchParams): Promise<{ status: number; body: string }> {
  const s = (p.get('s') || '').toUpperCase();
  const range = p.get('range') || '';
  const interval = p.get('interval') || '1d';
  const from = Number(p.get('from')) || 0;
  const to = Number(p.get('to')) || 0;
  if (!validSymbol(s) || INTERVALS.indexOf(interval) < 0 || (range && RANGES.indexOf(range) < 0) || (!range && !(from > 0))) {
    return { status: 400, body: JSON.stringify({ error: 'bad_request' }) };
  }
  const intraday = !/^1(d|wk|mo)$/.test(interval);
  // Bộ nhớ đệm: nến phút 30 giây, nến ngày 5 phút (mốc from/to làm tròn theo giờ để các lượt gọi gần nhau trùng khóa).
  const key = 'c|' + s + '|' + interval + '|' + (range || Math.floor(from / 3600) + '-' + Math.floor((to || 0) / 3600));
  const ttl = intraday ? 30_000 : 5 * 60_000;
  const hit = cached(key, ttl);
  if (hit) return { status: 200, body: hit };
  let fail = 'unreachable';
  for (const host of ['query1', 'query2']) {
    try {
      const data = parseYahooChart(await getJson(chartUrl(host, s, { range, interval, from, to }), HEADERS));
      if (data) {
        const body = JSON.stringify(data);
        remember(key, body);
        return { status: 200, body };
      }
      fail = 'no_data';
    } catch (e) {
      fail = String((e as Error).message || e).slice(0, 60);
      console.log('vst-us yahoo', host, s, fail);
      if (fail === 'upstream_404') break;
    }
  }
  // Dự phòng nến ngày: Nasdaq (cổ phiếu / ETF, không có chỉ số ^).
  if (!intraday && !s.startsWith('^')) {
    const fromS = from || Math.floor(Date.now() / 1000) - rangeDays(range) * 86400;
    for (const cls of ['stocks', 'etf']) {
      try {
        const data = parseNasdaqHist(await getJson(nasdaqHistUrl(s, cls, fromS, to), NASDAQ_HEADERS), s);
        if (data && data.t.length) {
          const body = JSON.stringify(interval === '1d' ? data : { ...data, note: 'daily' });
          remember(key, body);
          return { status: 200, body };
        }
      } catch (e) {
        console.log('vst-us nasdaq hist', cls, s, String((e as Error).message || e).slice(0, 60));
      }
    }
  }
  const stale = cache.get(key);
  if (stale) return { status: 200, body: stale.body };
  return { status: fail === 'upstream_404' || fail === 'no_data' ? 404 : 502, body: JSON.stringify({ error: fail }) };
}

function rangeDays(r: string): number {
  return ({ '1d': 3, '5d': 8, '1mo': 32, '3mo': 95, '6mo': 185, '1y': 370, '2y': 735, '5y': 1830, '10y': 3660, max: 9000 } as Record<string, number>)[r] || 370;
}

async function quotes(p: URLSearchParams): Promise<{ status: number; body: string }> {
  const list = (p.get('s') || '').toUpperCase().split(',').map((x) => x.trim()).filter(Boolean);
  if (!list.length || list.length > 40 || !list.every(validSymbol)) return { status: 400, body: JSON.stringify({ error: 'bad_request' }) };
  const key = 'q|' + list.slice().sort().join(',');
  const hit = cached(key, 30_000);
  if (hit) return { status: 200, body: hit };
  const rows: [string, number, number | null, number | null][] = [];
  const seen = new Set<string>();
  // spark nhận tối đa 20 mã / lượt.
  for (let i = 0; i < list.length; i += 20) {
    const part = list.slice(i, i + 20);
    for (const url of sparkUrls(part)) {
      try {
        const got = parseSpark(await getJson(url, HEADERS));
        for (const r of got) if (!seen.has(r[0])) { seen.add(r[0]); rows.push(r); }
        if (part.every((x) => seen.has(x))) break;
      } catch (e) {
        console.log('vst-us spark', String((e as Error).message || e).slice(0, 60));
      }
    }
  }
  if (!rows.length) {
    const stale = cache.get(key);
    if (stale) return { status: 200, body: stale.body };
    return { status: 502, body: JSON.stringify({ error: 'unreachable' }) };
  }
  const body = JSON.stringify({ at: Date.now(), rows });
  remember(key, body);
  return { status: 200, body };
}

async function screener(): Promise<{ status: number; body: string }> {
  const key = 'screener';
  const hit = cached(key, 3 * 60_000);
  if (hit) return { status: 200, body: hit };
  try {
    const raw = await getJson('https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&offset=0&download=true', NASDAQ_HEADERS, 25_000);
    const rows = parseScreener(raw);
    if (rows.length < 500) throw new Error('few_rows_' + rows.length);
    const body = JSON.stringify({ at: Date.now(), rows });
    remember(key, body);
    return { status: 200, body };
  } catch (e) {
    console.log('vst-us screener', String((e as Error).message || e).slice(0, 80));
    const stale = cache.get(key);
    if (stale) return { status: 200, body: stale.body };
    return { status: 502, body: JSON.stringify({ error: 'unreachable' }) };
  }
}

// ---------- SEC ----------
type Out = { status: number; body: string };
const SEC_FIN_TTL = 12 * 3600_000, SEC_INS_TTL = 3 * 3600_000, SEC_GAP_MS = 145, SEC_MAX = 40_000_000;
const SEC_SAMPLE = ['AAPL', 'KO', 'COST', 'JPM', 'GOOGL', 'BRK.B'];
const SHARES_SAMPLE = 'AAPL MSFT NVDA GOOGL GOOG AMZN META AVGO TSLA BRK-B JPM V WMT LLY KO COST HSY FOXA NWSA BF-B TSM ASML SHOP ARM F GE T BAC XOM CMCSA UPS'.split(' ');
let secNext = 0;
const samples = new Map<string, { until: number; body: string }>();
let tickers: { at: number; p: Promise<Map<string, string>> } | null = null;
const deals = new Map<string, Deal[]>(); // hồ sơ đã nộp không đổi nên giữ mãi

function secContact(): string | null {
  const v = (Deno.env.get('SEC_CONTACT') || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}

// Mọi lượt gọi SEC đi qua đây: xếp hàng cách nhau SEC_GAP_MS, khai liên hệ trong User-Agent. Không ghi địa chỉ liên hệ ra nhật ký.
async function sec(url: string): Promise<string> {
  const contact = secContact();
  if (!contact) throw new Error('not_configured');
  const now = Date.now(), at = Math.max(now, secNext);
  secNext = at + SEC_GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
  const r = await fetchT(url, { headers: { 'User-Agent': 'Stock dashboard ' + contact, Accept: 'application/json, application/xml, text/xml' } }, 25_000);
  if (!r.ok) { await r.body?.cancel(); throw new Error('sec_' + r.status); }
  const t = await r.text();
  if (t.length > SEC_MAX) throw new Error('too_large');
  return t;
}

async function secCik(sym: string): Promise<string | null> {
  if (!tickers || Date.now() - tickers.at > 24 * 3600_000) {
    const p = sec('https://www.sec.gov/files/company_tickers.json').then((t) => parseTickers(JSON.parse(t)));
    const mine = { at: Date.now(), p };
    tickers = mine;
    p.catch(() => { if (tickers === mine) tickers = null; });
  }
  return (await tickers.p).get(sym) || null;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);

async function secFin(s: string, cik: string): Promise<string> {
  const f = parseFacts(JSON.parse(await sec('https://data.sec.gov/api/xbrl/companyfacts/CIK' + cik + '.json')), daysAgo(6 * 366));
  return JSON.stringify(f ? { s, ...f } : { s, none: true });
}

async function secIns(s: string, cik: string): Promise<string> {
  const { list, total } = form4List(JSON.parse(await sec('https://data.sec.gov/submissions/CIK' + cik + '.json')), daysAgo(365), 30);
  let bad = 0;
  await Promise.all(list.map(async (x) => {
    if (deals.has(cik + x.id)) return;
    try {
      deals.set(cik + x.id, parseForm4(await sec(x.url), cik));
      if (deals.size > 3000) deals.delete(deals.keys().next().value as string);
    } catch (e) { bad++; console.log('vst-us form4', x.id, String((e as Error).message || e).slice(0, 40)); }
  }));
  if (list.length && bad > list.length / 2) throw new Error('form4');
  const rows = list.flatMap((x) => deals.get(cik + x.id) || []).sort((a, b) => (a[3] < b[3] ? 1 : a[3] > b[3] ? -1 : 0));
  return JSON.stringify({ s, rows, from: list.length ? list[list.length - 1].date : null, total, read: list.length - bad });
}

async function secShares(): Promise<Out> {
  const hit = cached('sec|shares', SEC_FIN_TTL * 2);
  if (hit) return { status: 200, body: hit };
  if (!secContact()) return { status: 503, body: JSON.stringify({ error: 'not_configured' }) };
  try {
    const q = lastQuarters(Date.now(), 5), base = 'https://data.sec.gov/api/xbrl/frames/';
    const get = (path: string) => sec(base + path + '.json').then((t) => JSON.parse(t)).catch((e) => { console.log('vst-us frames', path, String((e as Error).message || e).slice(0, 40)); return null; });
    await secCik('AAPL');
    // Trang bìa: 5 quý, để có cả công ty nước ngoài chỉ nộp báo cáo năm (20-F, 40-F).
    const cover = await Promise.all(q.map((x) => get('dei/EntityCommonStockSharesOutstanding/shares/' + x + 'I')));
    const avg = await Promise.all(q.slice(1, 3).flatMap((x) => ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfSharesOutstandingBasic'].map((t) => get('us-gaap/' + t + '/shares/' + x))));
    const dil = latestFrame(avg.filter((_, i) => i % 2 === 0)), basic = latestFrame(avg.filter((_, i) => i % 2 === 1));
    for (const [k, v] of basic) if (!dil.has(k)) dil.set(k, v);
    const s = sharesTable(await tickers!.p, latestFrame(cover), dil), n = Object.keys(s).length;
    if (n < 2000) throw new Error('few_rows');
    const body = JSON.stringify({ at: Date.now(), n, s });
    remember('sec|shares', body);
    return { status: 200, body };
  } catch (e) {
    console.log('vst-us shares', String((e as Error).message || e).replace(/\S+@\S+/g, '').slice(0, 60));
    const stale = cache.get('sec|shares');
    return stale ? { status: 200, body: stale.body } : { status: 502, body: JSON.stringify({ error: 'unreachable' }) };
  }
}

async function company(p: URLSearchParams): Promise<Out> {
  if (p.get('k') === 'shares') return await secShares();
  const k = p.get('k') || '', s = secSymbol(p.get('s') || '');
  if (!s || (k !== 'fin' && k !== 'ins')) return { status: 400, body: JSON.stringify({ error: 'bad_request' }) };
  const key = 'sec|' + k + '|' + s, hit = cached(key, k === 'fin' ? SEC_FIN_TTL : SEC_INS_TTL);
  if (hit) return { status: 200, body: hit };
  if (!secContact()) return { status: 503, body: JSON.stringify({ error: 'not_configured' }) };
  try {
    const cik = await secCik(s);
    const body = !cik ? JSON.stringify({ s, none: true }) : k === 'fin' ? await secFin(s, cik) : await secIns(s, cik);
    remember(key, body);
    return { status: 200, body };
  } catch (e) {
    const fail = String((e as Error).message || e).replace(/\S+@\S+/g, '').slice(0, 60);
    console.log('vst-us sec', k, s, fail);
    const stale = cache.get(key);
    if (stale) return { status: 200, body: stale.body };
    return { status: 502, body: JSON.stringify({ error: /^(sec_\d+|too_large|form4)$/.test(fail) ? fail : 'unreachable' }) };
  }
}

// ?health=shares&s=V,HSY (tối đa 200 mã, bỏ trống = mã mẫu): số cổ phiếu công khai trong hồ sơ SEC, để đối chiếu.
async function sampleShares(list: string[]): Promise<Out> {
  const r = await secShares();
  if (r.status !== 200) return r;
  const d = JSON.parse(r.body);
  return { status: 200, body: JSON.stringify({ at: d.at, n: d.n, s: Object.fromEntries((list.length ? list : SHARES_SAMPLE).map((t) => [t, d.s[t] ?? null])) }) };
}

// Mẫu công khai của vài mã cố định (SEC_SAMPLE): { at, r: { 'fin|KO': {…}, 'ins|KO': {…} } }. Giữ 3 giờ, có lỗi thì 1 phút.
async function sampleSec(s: string): Promise<Out> {
  if (!SEC_SAMPLE.includes(s)) return { status: 400, body: JSON.stringify({ error: 'bad_request' }) };
  const old = samples.get(s);
  if (old && Date.now() < old.until) return { status: 200, body: old.body };
  const fin = await company(new URLSearchParams({ k: 'fin', s })), ins = await company(new URLSearchParams({ k: 'ins', s }));
  const body = '{"at":"' + new Date().toISOString() + '","r":{"fin|' + s + '":' + fin.body + ',"ins|' + s + '":' + ins.body + '}}';
  samples.set(s, { until: Date.now() + (fin.status === 200 && ins.status === 200 ? 3 * 3600_000 : 60_000), body });
  return { status: 200, body };
}

async function runHealth(): Promise<string> {
  if (health && Date.now() - health.at < 10 * 60_000) return health.body;
  const probe = async (fn: () => Promise<{ status: number; body: string }>) => {
    const t0 = Date.now();
    try {
      const r = await fn();
      return { ok: r.status === 200, status: r.status, bytes: r.body.length, ms: Date.now() - t0, head: r.body.slice(0, 90) };
    } catch (e) {
      return { ok: false, error: String(e).slice(0, 120) };
    }
  };
  const out = {
    chart_day: await probe(() => chart(new URLSearchParams('src=chart&s=AAPL&range=1mo&interval=1d'))),
    chart_min: await probe(() => chart(new URLSearchParams('src=chart&s=SPY&range=1d&interval=5m'))),
    chart_index: await probe(() => chart(new URLSearchParams('src=chart&s=^GSPC&range=1mo&interval=1d'))),
    quotes: await probe(() => quotes(new URLSearchParams('src=quotes&s=SPY,QQQ,^GSPC,^VIX'))),
    screener: await probe(() => screener()),
    company: await probe(() => company(new URLSearchParams('k=fin&s=KO'))),
  };
  const body = JSON.stringify({ at: new Date().toISOString(), sources: out });
  health = { at: Date.now(), body };
  return body;
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (req.method !== 'GET') return reply(req, 405, JSON.stringify({ error: 'method' }));
    const p = new URL(req.url).searchParams;
    if (p.get('health') === '1') return reply(req, 200, await runHealth());
    if (p.get('health') === 'sec') { const h = await sampleSec((p.get('s') || '').toUpperCase()); return reply(req, h.status, h.body); }
    if (p.get('health') === 'shares') { const h = await sampleShares((p.get('s') || '').toUpperCase().split(',').filter((x) => secSymbol(x) === x).slice(0, 200)); return reply(req, h.status, h.body); }
    if (!(await allowed(req))) return reply(req, 401, JSON.stringify({ error: 'unauthorized' }));
    const src = p.get('src') || '';
    let r: { status: number; body: string };
    if (src === 'chart') r = await chart(p);
    else if (src === 'quotes') r = await quotes(p);
    else if (src === 'screener') r = await screener();
    else if (src === 'sec') r = await company(p);
    else r = { status: 400, body: JSON.stringify({ error: 'bad_request' }) };
    return reply(req, r.status, r.body);
  });
}
