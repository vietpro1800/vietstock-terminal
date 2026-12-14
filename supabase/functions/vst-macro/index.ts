// Máy chủ trung gian cho tab Vĩ mô (Supabase Edge Function, Deno).
// Các nguồn số liệu vĩ mô công khai, miễn phí, không cần khóa nhưng không bật CORS (trình duyệt không gọi thẳng được)
// → hàm này gọi hộ theo DANH SÁCH CỐ ĐỊNH, giữ bộ nhớ đệm và trả NGUYÊN VĂN nội dung (trình duyệt tự đọc bằng js/macro.js).
//
// GET /functions/v1/vst-macro?src=<nguồn>&...   Header: Authorization: Bearer <access token>, apikey: <publishable key>
//   src=ff&week=this|next           lịch kinh tế tuần (bản xuất JSON công khai của Forex Factory)
//   src=fred&id=DGS10&from=YYYY-MM-DD  chuỗi số liệu FRED (CSV fredgraph, không khóa)
//   src=bis&areas=US+CN&from=YYYY-MM   lãi suất điều hành các NHTW (BIS WS_CBPOL, CSV, tháng)
//   src=imf&ind=NGDP_RPCH&c=USA,CHN    IMF DataMapper (năm, có dự báo)
//   src=wb&ind=NE.EXP.GNFS.CD&c=VNM;USA&n=15   World Bank (năm)
//   src=vcb                         bảng tỷ giá Vietcombank (XML)
//   src=ecb&from=YYYY-MM-DD         tỷ giá tham chiếu ECB qua Frankfurter (tính DXY)
//   src=rss&u=<url>                 RSS tin vĩ mô (chỉ các tên miền trong RSS_HOSTS)
//   src=vnlist                      danh sách file "Biểu số liệu" tháng của Tổng cục Thống kê (nso.gov.vn, WordPress media)
//   src=vnfile&u=<url>&post=<id>    (chỉ quản trị viên) đọc 1 file biểu + lời văn báo cáo → ghi bảng vn_macro qua RPC
//                                   vn_macro_put bằng chính access token của quản trị viên (không khóa bí mật)
// GET ?health=1 (không cần đăng nhập): chỉ báo từng nguồn có gọi được không (không trả số liệu).
// GET ?vncheck=1[&u=<url biểu>] (không cần đăng nhập): đọc thử file biểu mới nhất, chỉ báo kỳ + số dòng đọc được;
//     ?vncheck=list: danh sách file biểu tháng (địa chỉ công khai); &dump=titles|<tên sheet>: ghi vào log các dòng đầu để gỡ lỗi bố cục.
//
// Chỉ người dùng đăng nhập + `active` (như vst-ticks). Không dùng khóa bí mật. ALLOWED_ORIGINS (tùy chọn) thêm origin được phép.
import { fillMerges, filePeriod, htmlText, NSO_HOST, parseReportText, parseWorkbook, pickFiles, type Cell, type Row } from './vn.ts';

const DEFAULT_ORIGINS = [
  'https://vietpro1800.github.io', 'https://vntradepro.github.io', 'https://tradingnew.github.io',
  'http://localhost:8765', 'http://127.0.0.1:8765',
];
const TIMEOUT_MS = 15_000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TTL: Record<string, number> = {
  ff: 20 * 60_000, fred: 3 * 3600_000, bis: 12 * 3600_000, imf: 12 * 3600_000, wb: 12 * 3600_000,
  vcb: 20 * 60_000, ecb: 3 * 3600_000, rss: 10 * 60_000,
};
const RSS_HOSTS = [
  'feeds.bloomberg.com', 'news.google.com', 'www.investing.com', 'www.cnbc.com', 'search.cnbc.com',
  'www.federalreserve.gov', 'www.ecb.europa.eu', 'vneconomy.vn', 'cafef.vn', 'vietstock.vn', 'www.fxstreet.com',
];
const MAX_BYTES = 3_000_000;
const HEADER_SETS: Record<string, string>[] = [
  { 'User-Agent': UA, Accept: '*/*' },
  { 'User-Agent': 'vst-macro/1.0 (+https://github.com/vietpro1800/vietstock-terminal)', Accept: '*/*' },
  { Accept: '*/*' },
];

const cache = new Map<string, { at: number; body: string; type: string }>();
const authCache = new Map<string, { until: number; role: string }>();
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

function reply(req: Request, status: number, body: string, type = 'application/json; charset=utf-8', extra?: Record<string, string>): Response {
  return new Response(body, { status, headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...cors(req), ...(extra || {}) } });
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

// Vai trò của người gọi ('admin' | 'user') nếu đăng nhập + active + được cấp mục Vĩ mô (admin: mọi mục); null nếu không.
async function whoami(req: Request): Promise<string | null> {
  const auth = req.headers.get('Authorization') || '';
  const apikey = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const base = Deno.env.get('SUPABASE_URL');
  if (!base || !/^Bearer\s+\S+/.test(auth) || !apikey) return null;
  const token = auth.replace(/^Bearer\s+/, '');
  const cached = authCache.get(token);
  if (cached && cached.until > Date.now()) return cached.role;
  const h = { Authorization: 'Bearer ' + token, apikey };
  const u = await fetchT(base + '/auth/v1/user', { headers: h });
  if (!u.ok) return null;
  const user = await u.json();
  if (!user || !user.id) return null;
  const p = await fetchT(base + '/rest/v1/profiles?select=status,role,pages&id=eq.' + encodeURIComponent(user.id), { headers: h });
  if (!p.ok) return null;
  const rows = await p.json();
  const r = Array.isArray(rows) ? rows[0] : null;
  if (!r || r.status !== 'active') return null;
  const role = r.role === 'admin' ? 'admin' : 'user';
  if (role !== 'admin' && !(Array.isArray(r.pages) && r.pages.includes('macro'))) return null;
  authCache.set(token, { until: Date.now() + 5 * 60_000, role });
  return role;
}

const reDate = /^\d{4}-\d{2}-\d{2}$/;
const reMonth = /^\d{4}-\d{2}$/;

// Địa chỉ nguồn theo tham số (chỉ ghép từ mẫu cố định; tham số lạ → null = 400).
export function upstream(p: URLSearchParams): { url: string; type: string } | null {
  const src = p.get('src') || '';
  if (src === 'ff') {
    const week = p.get('week') === 'next' ? 'nextweek' : 'thisweek';
    return { url: 'https://nfs.faireconomy.media/ff_calendar_' + week + '.json', type: 'application/json; charset=utf-8' };
  }
  if (src === 'fred') {
    const id = p.get('id') || '';
    const from = p.get('from') || '';
    if (!/^[A-Z0-9_]{2,40}$/.test(id) || (from && !reDate.test(from))) return null;
    return { url: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + id + (from ? '&cosd=' + from : ''), type: 'text/csv; charset=utf-8' };
  }
  if (src === 'bis') {
    const areas = (p.get('areas') || '').replace(/ /g, '+'); // '+' trong query bị đọc thành dấu cách
    const from = p.get('from') || '';
    if (!/^[A-Z]{2}(\+[A-Z]{2}){0,29}$/.test(areas) || (from && !reMonth.test(from))) return null;
    return {
      url: 'https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/M.' + areas + '?format=csv' + (from ? '&startPeriod=' + from : ''),
      type: 'text/csv; charset=utf-8',
    };
  }
  if (src === 'imf') {
    const ind = p.get('ind') || '';
    const c = p.get('c') || '';
    if (!/^[A-Za-z0-9_]{2,40}$/.test(ind) || !/^[A-Z0-9_]{2,12}(,[A-Z0-9_]{2,12}){0,29}$/.test(c)) return null;
    return { url: 'https://www.imf.org/external/datamapper/api/v1/' + ind + '/' + c.split(',').join('/'), type: 'application/json; charset=utf-8' };
  }
  if (src === 'wb') {
    const ind = p.get('ind') || '';
    const c = p.get('c') || '';
    const n = Math.max(1, Math.min(60, Number(p.get('n')) || 15));
    if (!/^[A-Z0-9.]{3,40}$/.test(ind) || !/^[A-Z0-9]{3}(;[A-Z0-9]{3}){0,29}$/.test(c)) return null;
    return {
      url: 'https://api.worldbank.org/v2/country/' + c + '/indicator/' + ind + '?format=json&per_page=2000&mrv=' + n,
      type: 'application/json; charset=utf-8',
    };
  }
  if (src === 'vcb') {
    return { url: 'https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx', type: 'application/xml; charset=utf-8' };
  }
  if (src === 'ecb') {
    const from = p.get('from') || '';
    if (!reDate.test(from)) return null;
    return { url: 'https://api.frankfurter.dev/v1/' + from + '..?base=USD&symbols=EUR,JPY,GBP,CAD,SEK,CHF', type: 'application/json; charset=utf-8' };
  }
  if (src === 'rss') {
    const u = p.get('u') || '';
    let parsed: URL;
    try { parsed = new URL(u); } catch { return null; }
    if (parsed.protocol !== 'https:' || !RSS_HOSTS.includes(parsed.hostname)) return null;
    return { url: parsed.toString(), type: 'application/xml; charset=utf-8' };
  }
  return null;
}

// Bộ nhớ đệm theo địa chỉ nguồn, hạn theo TTL từng nguồn; nguồn lỗi mà còn bản cũ thì trả bản cũ.
async function load(p: URLSearchParams): Promise<{ status: number; body: string; type: string }> {
  const up = upstream(p);
  if (!up) return { status: 400, body: JSON.stringify({ error: 'bad_request' }), type: 'application/json; charset=utf-8' };
  const src = p.get('src') || '';
  const key = up.url;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (TTL[src] || 600_000)) return { status: 200, body: hit.body, type: hit.type };
  // Một số nguồn (FRED, IMF) từ chối theo kiểu trình duyệt giả → thử lần lượt vài bộ tiêu đề.
  let res: Response | null = null;
  let fail = 'unreachable';
  for (const headers of HEADER_SETS) {
    try {
      res = await fetchT(up.url, { headers });
      if (res.ok) break;
      fail = 'upstream_' + res.status;
      console.log('vst-macro', src, 'upstream', res.status, up.url);
      if (res.status === 404 || res.status === 400) break;
    } catch (e) {
      res = null;
      fail = 'upstream_unreachable';
      console.log('vst-macro', src, 'unreachable', String(e).slice(0, 200));
    }
  }
  if (!res || !res.ok) {
    if (hit) return { status: 200, body: hit.body, type: hit.type }; // nguồn tạm lỗi → trả bản cũ
    return { status: res && res.status === 404 ? 404 : 502, body: JSON.stringify({ error: fail, src }), type: 'application/json; charset=utf-8' };
  }
  const body = await res.text();
  if (body.length > MAX_BYTES) return { status: 502, body: JSON.stringify({ error: 'too_large', src }), type: 'application/json; charset=utf-8' };
  cache.set(key, { at: Date.now(), body, type: up.type });
  if (cache.size > 300) cache.delete(cache.keys().next().value as string);
  return { status: 200, body, type: up.type };
}


// ---------- Số liệu tháng Việt Nam (Tổng cục Thống kê) ----------
const NSO = 'https://' + NSO_HOST;
let vnList: { at: number; body: string } | null = null;
const vnChecks = new Map<string, { at: number; body: string }>();

async function nsoGet(url: string, ms = 25_000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { headers: HEADER_SETS[0], signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function listVnFiles(): Promise<string> {
  if (vnList && Date.now() - vnList.at < 6 * 3600_000) return vnList.body;
  const media: { source_url?: string; date?: string; post?: number }[] = [];
  // File biểu tháng có lúc tên "Bieu-...", có lúc "So-lieu-..." → tìm cả hai.
  for (const term of ['Bieu', 'So-lieu']) {
    for (let page = 1; page <= 3; page++) {
      const r = await nsoGet(NSO + '/wp-json/wp/v2/media?search=' + term + '&per_page=100&page=' + page + '&_fields=date,source_url,post,title');
      if (!r.ok) break;
      const arr = await r.json();
      if (!Array.isArray(arr) || !arr.length) break;
      media.push(...arr);
      if (arr.length < 100) break;
    }
  }
  if (!media.length) throw new Error('nso_list_failed');
  const body = JSON.stringify({ at: new Date().toISOString(), files: pickFiles(media) });
  vnList = { at: Date.now(), body };
  return body;
}

// Tải + đọc 1 file biểu (và lời văn báo cáo kèm theo nếu biết bài đăng) → kỳ + các dòng.
async function readVnFile(url: string, post: number, dump = ''): Promise<{ period: { y: number; m: number } | null; rows: Row[]; found: string[]; note: string }> {
  const r = await nsoGet(url, 40_000);
  if (!r.ok) throw new Error('nso_file_' + r.status);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > 8_000_000) throw new Error('nso_file_too_large');
  const XLSX = await import('npm:xlsx@0.18.5');
  const wb = XLSX.read(buf, { type: 'array', dense: false });
  const sheets: Record<string, Cell[][]> = {};
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true }) as Cell[][];
    sheets[name] = fillMerges(aoa.slice(0, 400), ws['!merges']);
  }
  if (dump) {
    // Gỡ lỗi bố cục file cũ: ghi vào log các dòng đầu của sheet (số liệu công khai của Tổng cục Thống kê).
    for (const name of Object.keys(sheets)) {
      const all = dump === 'titles';
      if (!all && !name.toLowerCase().includes(dump.toLowerCase())) continue;
      const head = sheets[name].slice(0, all ? 3 : 25).map((r) => (r || []).map((x) => (x == null ? '' : String(x).slice(0, 60))).join('|')).join(' // ');
      console.log('vst-macro vndump', name, head.slice(0, 6000));
    }
  }
  const res = parseWorkbook(sheets);
  let note = '';
  const fp = filePeriod(url);
  if (res.period && fp && (fp.y !== res.period.y || fp.m !== res.period.m)) note = 'kỳ trong file khác tên file';
  if (res.period && post > 0) {
    try {
      const h = await nsoGet(NSO + '/?p=' + post);
      if (h.ok && new URL(h.url).hostname === NSO_HOST) res.rows.push(...parseReportText(htmlText(await h.text()), res.period.y, res.period.m));
    } catch (e) {
      note += (note ? '; ' : '') + 'không đọc được lời văn báo cáo';
      console.log('vst-macro vn report', String(e).slice(0, 160));
    }
  }
  return { ...res, note };
}

async function vnFile(req: Request, p: URLSearchParams): Promise<{ status: number; body: string }> {
  const url = p.get('u') || '';
  const post = Math.max(0, Math.min(1e9, Number(p.get('post')) || 0));
  const date = p.get('date') || '';
  if (!filePeriod(url)) return { status: 400, body: JSON.stringify({ error: 'bad_request' }) };
  let res;
  try {
    res = await readVnFile(url, post);
  } catch (e) {
    res = { period: null, rows: [] as Row[], found: [] as string[], note: String(e).slice(0, 160) };
  }
  const per = res.period ? res.period.y + '-' + String(res.period.m).padStart(2, '0') + '-01' : null;
  const payload = {
    p_file: { url, period: per, uploaded_at: /^\d{4}-\d{2}-\d{2}T[\d:]{8}$/.test(date) ? date + '+07:00' : null, ok: !!per && res.rows.length > 0,
      note: res.note || (per ? '' : res.found && res.found.length === 0 ? 'không có bảng tiếng Việt (có thể là bản tiếng Anh)' : 'không đọc được kỳ báo cáo') },
    p_rows: res.rows.map((x) => ({ s: x.s, p: x.p, v: x.v, r: per })),
  };
  const base = Deno.env.get('SUPABASE_URL') || '';
  const rpc = await fetchT(base + '/rest/v1/rpc/vn_macro_put', {
    method: 'POST',
    headers: {
      Authorization: req.headers.get('Authorization') || '',
      apikey: req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const txt = await rpc.text();
  if (!rpc.ok) return { status: 502, body: JSON.stringify({ error: 'write_failed', detail: txt.slice(0, 200) }) };
  return { status: 200, body: JSON.stringify({ period: per, rows: res.rows.length, written: Number(txt) || 0, found: res.found, note: res.note }) };
}

async function vnCheck(p: URLSearchParams): Promise<string> {
  let url = p.get('u') || '';
  let post = Number(p.get('post')) || 0;
  if (!url) {
    const files = JSON.parse(await listVnFiles()).files;
    const last = files[files.length - 1];
    if (!last) return JSON.stringify({ error: 'no_files' });
    url = last.url;
    post = last.post;
  }
  if (!filePeriod(url)) return JSON.stringify({ error: 'bad_request' });
  const hit = p.get('dump') ? null : vnChecks.get(url);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.body;
  const t0 = Date.now();
  const dump = (p.get('dump') || '').slice(0, 30);
  const res = await readVnFile(url, post, dump);
  const series = new Set(res.rows.map((x) => x.s.split('.').slice(0, -1).join('.') || x.s));
  const body = JSON.stringify({ url, period: res.period, found: res.found, rows: res.rows.length, series: [...series], note: res.note, ms: Date.now() - t0 });
  // Nhật ký giới hạn ~10 KB mỗi dòng → ghi các dòng số liệu theo từng phần 60 dòng (phần i/n) để đọc lại đủ khi gỡ lỗi.
  const parts = Math.max(1, Math.ceil(res.rows.length / 60));
  for (let i = 0; i < parts; i++) console.log('vst-macro vncheck', url, (i + 1) + '/' + parts, JSON.stringify(res.rows.slice(i * 60, i * 60 + 60)));
  vnChecks.set(url, { at: Date.now(), body });
  return body;
}

async function runHealth(): Promise<string> {
  if (health && Date.now() - health.at < 10 * 60_000) return health.body;
  const y = new Date().getUTCFullYear();
  const probes: Record<string, string> = {
    ff: 'src=ff&week=this',
    ff_next: 'src=ff&week=next',
    fred: 'src=fred&id=DGS10&from=' + (y - 1) + '-01-01',
    bis: 'src=bis&areas=US+CN&from=' + (y - 1) + '-01',
    imf: 'src=imf&ind=NGDP_RPCH&c=USA,VNM',
    wb: 'src=wb&ind=NE.EXP.GNFS.CD&c=VNM&n=3',
    vcb: 'src=vcb',
    ecb: 'src=ecb&from=' + y + '-01-02',
    rss: 'src=rss&u=' + encodeURIComponent('https://feeds.bloomberg.com/economics/news.rss'),
  };
  const out: Record<string, unknown> = {};
  await Promise.all(Object.keys(probes).map(async (k) => {
    const t0 = Date.now();
    try {
      const r = await load(new URLSearchParams(probes[k]));
      out[k] = { ok: r.status === 200, status: r.status, bytes: r.body.length, ms: Date.now() - t0, head: r.body.slice(0, 80) };
    } catch (e) {
      out[k] = { ok: false, error: String(e).slice(0, 120) };
    }
  }));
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
    if (p.get('vncheck')) {
      try { return reply(req, 200, p.get('vncheck') === 'list' ? await listVnFiles() : await vnCheck(p)); } catch (e) { return reply(req, 502, JSON.stringify({ error: String(e).slice(0, 160) })); }
    }
    const role = await whoami(req);
    if (!role) return reply(req, 401, JSON.stringify({ error: 'unauthorized' }));
    if (p.get('src') === 'vnlist') {
      try { return reply(req, 200, await listVnFiles()); } catch (e) { return reply(req, 502, JSON.stringify({ error: String(e).slice(0, 160) })); }
    }
    if (p.get('src') === 'vnfile') {
      if (role !== 'admin') return reply(req, 403, JSON.stringify({ error: 'admin_only' }));
      const r = await vnFile(req, p);
      return reply(req, r.status, r.body);
    }
    const r = await load(p);
    return reply(req, r.status, r.body, r.type);
  });
}
