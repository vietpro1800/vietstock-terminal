// Tỷ lệ nước ngoài nắm của cả sàn, cộng từ từng cổ phiếu (own.js) → bảng foreign_own, mục 24 supabase/schema.sql (Supabase Edge Function, Deno).
// Chỉ tính rồi trả lời, không ghi gì và không giữ khóa nào: lịch pg_cron gọi foreign_own_tick(), hàm SQL đó đọc trả lời và ghi bảng. Chỉ đọc nguồn công khai VNDirect.
// Chỉ gọi được bằng mã của lịch (header x-daily-job, chung mã với vst-daily, nằm trong Supabase Vault, không có trong code).
//   { day, state } → thêm một phiên | { syms, to } → cả lịch sử của một nhóm mã (nạp lần đầu)
// Hai file ghim theo mã commit REV: sửa thì đẩy lên GitHub, đổi REV rồi triển khai lại với --no-verify-jwt. Kiểm thử: node tests/own-market.test.js
import './shim.ts';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/99f47c7b0ce28a4879b95e983d6d75664758aca5/js/foreign-own.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/99f47c7b0ce28a4879b95e983d6d75664758aca5/supabase/functions/vst-own/own.js';

const O = (globalThis as any).VST.ownMarket;
const BASE = Deno.env.get('SUPABASE_URL') || '', ANON = Deno.env.get('SUPABASE_ANON_KEY') || '', DAY = /^\d{4}-\d{2}-\d{2}$/;
const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  const token = req.headers.get('x-daily-job') || '';
  if (!/^[0-9a-f]{64}$/.test(token)) return reply(401, { error: 'unauthorized' });
  const c = await fetch(BASE + '/rest/v1/rpc/daily_state', { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token, p_day: '2000-01-01' }), signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!c || !c.ok) return reply(c && (c.status === 401 || c.status === 403) ? 401 : 502, { error: 'check' });
  const t0 = Date.now();
  try {
    const b = await req.json();
    const r = Array.isArray(b.syms) && b.syms.length <= 40 && b.syms.every((s: unknown) => /^[A-Z0-9]{3,8}$/.test(String(s))) && DAY.test(b.to) ? await O.history(b.syms, b.to)
      : DAY.test(b.day) && b.state && typeof b.state === 'object' ? await O.daily(b.day, b.state) : null;
    if (!r) return reply(400, { error: 'body' });
    console.log('vst-own', b.day || b.syms.length + ' mã', r.wait || '', Date.now() - t0 + ' ms');
    return reply(200, r);
  } catch (e) {
    console.error('vst-own', String(e).slice(0, 200));
    return reply(502, { error: String((e as Error).message || e).slice(0, 200) });
  }
});
