// Máy chủ MCP riêng của web ThảoChi Stock (Supabase Edge Function, Deno): Claude gọi để lấy số liệu thị trường và vẽ lên Đồ thị kỹ thuật.
// Địa chỉ: POST /functions/v1/vst-mcp/<mã bí mật>, hoặc POST /functions/v1/vst-mcp kèm header Authorization: Bearer <mã> | x-api-key: <mã>.
//
// Mã bí mật do cơ sở dữ liệu tự sinh khi admin bấm "Tạo địa chỉ" ở trang Quản trị; máy chủ chỉ giữ bản băm SHA-256 (bảng mcp_keys, mục 17
// supabase/schema.sql). Đổi mã thì mã cũ hết hiệu lực ngay. KHÔNG ghi mã, đường dẫn hay header ra nhật ký.
// Mã này mở được: số liệu thị trường công khai, kho vĩ mô của web, kết quả tính sẵn cả thị trường (daily_scan), và HAI phần riêng của tài khoản quản trị: Xếp hạng cơ bản (file FiinPro) và danh mục giả lập (mine.js).
// Không đọc email, Nhật ký lệnh, danh mục hay dữ liệu của tài khoản khác. Đọc: host bên dưới chỉ GET bảng trong TABLES và file trong bucket powerrank.
// Ghi: đúng một chỗ, hình và bài ý kiến trên Đồ thị kỹ thuật của tài khoản quản trị, qua các hàm SQL jarvis_read / jarvis_draw / jarvis_drop / jarvis_note / jarvis_notes (mục 19, 20 schema.sql). Ai có mã thì vẽ được lớp Jarvis
// và xóa được nét của chủ web (hai bước, luôn có bản để khôi phục), nên mã phải giữ kín như mật khẩu.
// Giới hạn lượt gọi đếm trong cơ sở dữ liệu (hàm mcp_check): mỗi phút và mỗi ngày.
//
// Giao thức: MCP qua Streamable HTTP, không giữ phiên, trả JSON. Hiểu cả bản cũ (initialize, 2025-03-26 → 2025-11-25) lẫn bản 2026-07-28 (server/discover).
// Số liệu và công cụ nằm ở data.js, more.js, mine.js, scan.js, draw.js, cw.js, web.js, stock.js, market.js, lab.js, quant.js, ghim theo mã commit REV cùng các file js/ của web (đổi data.js: đổi REV rồi triển khai lại; kiểm thử: node tests/mcp-fn.test.js).
// Triển khai với --no-verify-jwt (hàm tự kiểm mã).
import './shim.ts';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/config.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/exchanges.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/universe.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/us-universe.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/assets.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/flow.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/market-clock.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/indicators.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/chart-super.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/chart-studies.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/consult.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/fear-greed.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/pe-bands.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/macro.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/macro-vn.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/commodity.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/powerrank.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/powerrank-review.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/asset-quality.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/valuation.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/backtest.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/paper.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/scan.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/jarvis-view.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/warrants.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/warrants-data.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/futures.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/cw-bulletin.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/data.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/overview.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/priceboard.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/insider.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/corp-events.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/news.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/rs-rating.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/turnover.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/impact.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/snowflake.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/strategy-facts.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/signals.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/tech-report.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/symbol-report.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/heatmap.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/breadth-adv.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/market-timing.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/market-health.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/ma-breadth.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/sector-flow.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/rrg.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/bottoms.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/bulletin.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/bulletin-week.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/us-market.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/bulletin-morning.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/market-report.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/reader.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/lab-core.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/season.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/correl.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/portfolio-opt.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/calc.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/dca.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/precedent.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/risk-profile.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/pairs.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/asset-race.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/session-stats.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/drivers.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/alloc.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/long-channel.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/quick-check.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/asset-quant.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/markets.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/patterns.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/us-fund.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/chart-auto-tools.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/chart-auto.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/quant.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/formula.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/quant-parts.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/quant-opt.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/world-facts.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/js/futures-lab.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/data.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/more.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/mine.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/scan.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/draw.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/cw.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/web.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/stock.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/market.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/lab.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/f52e205710c9841a6a001bfa5908a0549e061ed4/supabase/functions/vst-mcp/quant.js';

const M = (globalThis as any).VST.mcp;
const BASE = Deno.env.get('SUPABASE_URL') || '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const INFO = { name: 'thaochi-stock', title: 'ThảoChi Stock', version: '3.3.0' };
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'], MODERN = '2026-07-28';
const ORIGINS = ['https://claude.ai', 'https://claude.com'];
const KEY = /^tc[0-9a-f]{48}$/;
const META = 'io.modelcontextprotocol/';
const MAX_BODY = 40_000;

// Đường đọc cơ sở dữ liệu cho more.js, mine.js, scan.js: chỉ các bảng và bucket ghi ở đây, chỉ đọc.
const TABLES = /^(macro_store|vn_macro|profiles|paper_portfolios|daily_scan|jarvis_layers)\?select=/;
const AUTH = { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE };
async function read(path: string, init?: RequestInit): Promise<Response> {
  const r = await fetch(BASE + path, { ...init, headers: { ...AUTH, ...((init && init.headers) || {}) }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(path.split('?')[0].slice(0, 60) + ' ' + r.status);
  return r;
}
M.host = {
  rest: async (path: string) => { if (!TABLES.test(path)) throw new Error('bảng lạ'); return (await read('/rest/v1/' + path)).json(); },
  list: async (bucket: string, prefix: string) => { if (bucket !== 'powerrank') throw new Error('bucket lạ'); return ((await (await read('/storage/v1/object/list/' + bucket, { method: 'POST', body: JSON.stringify({ prefix, limit: 100 }), headers: { 'Content-Type': 'application/json' } })).json()) as { name: string }[]).map((x) => x.name); },
  file: async (bucket: string, name: string) => { if (bucket !== 'powerrank' || !/^(shared\/[\w.-]+|snowflake\.json)$/.test(name)) throw new Error('file lạ'); return (await read('/storage/v1/object/' + bucket + '/' + name)).arrayBuffer(); },
  rpc: async (name: string, body: unknown) => { if (!/^jarvis_(read|draw|drop|notes?)$/.test(name)) throw new Error('hàm lạ'); return (await read('/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })).json(); },
  // Chữ ký cho mã xác nhận xóa nét: chỉ máy chủ tạo và kiểm được.
  sign: async (text: string) => {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('jarvis|' + SERVICE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');
  },
};

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };

function send(status: number, data: unknown): Response {
  return new Response(data === null ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
const fail = (status: number, id: unknown, code: number, message: string, data?: unknown) => send(status, { jsonrpc: '2.0', id: id ?? null, error: data ? { code, message, data } : { code, message } });

function keyOf(req: Request): string {
  const auth = /^Bearer\s+(\S+)$/.exec(req.headers.get('Authorization') || ''), last = new URL(req.url).pathname.split('/').filter(Boolean).pop() || '';
  return [auth ? auth[1] : '', req.headers.get('x-api-key') || '', last].find((k) => KEY.test(k)) || '';
}

// 'ok' | 'no' (sai mã) | 'slow' (quá giới hạn lượt gọi)
async function check(key: string): Promise<string> {
  if (!key) return 'no';
  const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))), (b) => b.toString(16).padStart(2, '0')).join('');
  const r = await fetch(BASE + '/rest/v1/rpc/mcp_check', { method: 'POST', body: JSON.stringify({ p_hash: h }), headers: { 'Content-Type': 'application/json', apikey: SERVICE, Authorization: 'Bearer ' + SERVICE } });
  if (!r.ok) throw new Error('mcp_check ' + r.status);
  return String(await r.json());
}

async function call(p: any): Promise<unknown> {
  const name = String((p && p.name) || '');
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await M.call(name, p.arguments)) }] };
  } catch (e) {
    const err = e as Error & { user?: boolean };
    if (!err.user) console.error('vst-mcp', name, String(err.message).slice(0, 120));
    return { isError: true, content: [{ type: 'text', text: err.user ? err.message : 'Nguồn dữ liệu không trả lời lúc này. Thử lại sau vài phút, đừng tự điền số.' }] };
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  if (origin && !ORIGINS.includes(origin)) return send(403, { error: 'origin' });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  let gate = '';
  try { gate = await check(keyOf(req)); } catch (e) { console.error('vst-mcp', (e as Error).message); return send(503, { error: 'Máy chủ tạm thời không kiểm được mã.' }); }
  if (gate === 'slow') return new Response(JSON.stringify({ error: 'Gọi quá nhanh hoặc quá nhiều trong ngày.' }), { status: 429, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '60' } });
  if (gate !== 'ok') return send(401, { error: 'Mã không đúng hoặc đã đổi.' });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, null, -32600, 'Yêu cầu quá dài');
  let m: Rpc;
  try { m = JSON.parse(raw); } catch { return fail(400, null, -32700, 'Parse error'); }
  if (!m || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return fail(400, null, -32600, 'Invalid Request');
  if (m.id === undefined) return new Response(null, { status: 202 }); // thông báo

  const meta = (m.params && m.params._meta) || {}, inBody = meta[META + 'protocolVersion'], inHead = req.headers.get('MCP-Protocol-Version');
  const modern = inBody !== undefined || inHead === MODERN || m.method === 'server/discover';
  if (modern) {
    const v = inBody || inHead || MODERN;
    if (inBody && inHead && inBody !== inHead) return fail(400, m.id, -32020, 'Header mismatch: MCP-Protocol-Version');
    if (v !== MODERN) return fail(400, m.id, -32022, 'Unsupported protocol version', { supported: [MODERN], requested: v });
    const mm = req.headers.get('Mcp-Method'), mn = req.headers.get('Mcp-Name');
    if (mm && mm !== m.method) return fail(400, m.id, -32020, 'Header mismatch: Mcp-Method');
    if (mn && m.method === 'tools/call' && mn !== (m.params && m.params.name)) return fail(400, m.id, -32020, 'Header mismatch: Mcp-Name');
  }
  const ok = (r: any, cacheable = false) => send(200, { jsonrpc: '2.0', id: m.id, result: modern ? { resultType: 'complete', ...r, ...(cacheable ? { ttlMs: 3_600_000, cacheScope: 'private' } : {}), _meta: { [META + 'serverInfo']: INFO } } : r });

  switch (m.method) {
    case 'server/discover': return ok({ supportedVersions: [MODERN], capabilities: { tools: {} }, instructions: M.guide }, true);
    case 'initialize': {
      const want = String((m.params && m.params.protocolVersion) || '');
      return ok({ protocolVersion: LEGACY.includes(want) ? want : LEGACY[0], capabilities: { tools: {} }, serverInfo: INFO, instructions: M.guide });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: M.tools }, true);
    case 'tools/call': {
      if (!M.has(String((m.params && m.params.name) || ''))) return fail(modern ? 400 : 200, m.id, -32602, 'Unknown tool');
      return ok(await call(m.params));
    }
    default: return fail(modern ? 404 : 200, m.id, -32601, 'Method not found');
  }
});
