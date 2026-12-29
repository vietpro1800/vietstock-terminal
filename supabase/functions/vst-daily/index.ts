// Tính sẵn cả thị trường sau mỗi phiên (Supabase Edge Function, Deno): lọc mã, điểm mua Quant, mẫu hình → bảng daily_scan, vst-mcp đọc lại.
// Lịch pg_cron gọi daily_tick() (mục 18 supabase/schema.sql) 1 phút một lượt từ 16:10 các ngày thường cho tới khi đủ phần; mỗi lượt làm một phần (job.js) vì gói miễn phí giới hạn thời gian tính.
// Chỉ gọi được bằng mã của lịch (header x-daily-job, sinh trong Supabase Vault, không có trong code). Hàm này không giữ khóa nào: đọc, ghi cơ sở dữ liệu qua hai hàm SQL
// daily_state / daily_put, sai mã thì cơ sở dữ liệu từ chối. Chỉ đọc nguồn công khai VNDirect.
// Các file js/ của web và job.js ghim theo mã commit REV: sửa file nào trong danh sách thì đẩy lên GitHub, đổi REV rồi triển khai lại với --no-verify-jwt. Kiểm thử: node tests/daily-job.test.js
import './shim.ts';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/config.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/exchanges.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/universe.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/market-clock.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/indicators.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/backtest.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/scan.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/pe-rank.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/earnings.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/edge.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/daily.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/tomorrow.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/patterns.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/pattern-sim.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/warrants.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/js/cw-study.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/66161ac52326cf5036bb69d96b3b617498846bfa/supabase/functions/vst-daily/job.js';

const J = (globalThis as any).VST.dailyJob;
const BASE = Deno.env.get('SUPABASE_URL') || '', ANON = Deno.env.get('SUPABASE_ANON_KEY') || '';

async function rpc(name: string, body: unknown): Promise<any> {
  const r = await fetch(BASE + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(name + ' ' + r.status);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function work(token: string, day: string, st: any): Promise<void> {
  const t0 = Date.now();
  try {
    const mark = J.mark(st.parts, J.next(st.parts, st.ds ? JSON.parse(st.ds) : null));
    if (mark) await rpc('daily_put', { p_token: token, p_day: day, p_rows: mark });
    const r = await J.step({ day, parts: st.parts, ds: st.ds, tam: st.tam });
    if (r.rows) await rpc('daily_put', { p_token: token, p_day: day, p_rows: r.rows });
    console.log('vst-daily', day, r.part || '', r.note || r.wait || (r.done ? 'đã đủ' : ''), Date.now() - t0 + ' ms');
  } catch (e) {
    console.error('vst-daily', day, 'lỗi', String(e).slice(0, 200), Date.now() - t0 + ' ms');
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  const token = req.headers.get('x-daily-job') || '';
  if (!/^[0-9a-f]{64}$/.test(token)) return reply(401, { error: 'unauthorized' });
  const day = J.due(Date.now());
  if (!day) return reply(200, { wait: 'ngoài giờ' });
  let st;
  try { st = await rpc('daily_state', { p_token: token, p_day: day }); } catch (e) { return reply(/ 40[13]$/.test(String((e as Error).message)) ? 401 : 502, { error: 'state' }); }
  const p = J.next(st.parts, st.ds ? JSON.parse(st.ds) : null);
  if (!p) return reply(200, { done: true });
  const job = work(token, day, st), rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  if (rt) rt.waitUntil(job); else await job;
  return reply(202, { day, part: p });
});
